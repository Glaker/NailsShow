-- ---------------------------------------------------------------------------
-- Propósito : «Despachado» a mano, sin importar lo que diga el stock ni si
--             Producción dio fecha (pedido de Ventas, 2026-12-03). Hoy Berna
--             arma cajas sin reservar y el pedido sale en la realidad aunque
--             la app no lo deje despachar. Despachado, se puede cargar la
--             factura X (que ya acepta pedidos CUMPLIDO) y de ahí salen los
--             faltantes del pedido (20261202140000).
--             Copia de la vigente; cambios marcados NUEVO: se despacha desde
--             cualquier estado abierto (BORRADOR, ESPERANDO_FECHA,
--             FECHA_PROPUESTA, CONFIRMADO, EN_PRODUCCION), y si no estaba
--             aprobado queda dicho en la observación del despacho.
-- Reglas    : RN-54 (sin baja de stock no mueve stock; la baja es la de la
--             factura), RN-50 (auditado), D-factura-x-1. Lo pidió Ventas (Mati);
--             lo aprobó el codirector técnico.
-- Fecha     : 2026-12-03
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION comercial.despachar_pedido_reservado(p_pedido_id uuid, p_observacion text DEFAULT NULL::text, p_bajar_stock boolean DEFAULT false)
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_pedido    comercial.pedidos%rowtype;
  v_dep       record;
  v_renglones jsonb;
  v_n         integer := 0;
  v_menos     text;
  v_obs       text;
begin
  if not core.es_rol('VENTAS', 'ADMINISTRACION', 'DESPACHO') then
    raise exception 'Marcar un pedido despachado es de Ventas o Despacho.' using errcode = 'insufficient_privilege';
  end if;
  select * into v_pedido from comercial.pedidos where id = p_pedido_id for update;
  if not found or not v_pedido.es_venta or v_pedido.eliminado_en is not null then
    raise exception 'No es un pedido de venta vigente.' using errcode = 'check_violation';
  end if;
  -- NUEVO (2026-12-03): a mano, sin aprobar ni fecha de Producción. Solo
  -- un pedido ya cerrado no se despacha.
  if v_pedido.estado in ('CUMPLIDO', 'CANCELADO') then
    raise exception 'El pedido % ya está %.', v_pedido.numero, lower(v_pedido.estado::text)
      using errcode = 'check_violation';
  end if;

  -- Lo que sale con menos: pendiente de despachar mayor que lo reservado.
  select string_agg(format('%s sale %s de %s', pr.codigo_interno,
                           trim_scale(coalesce(x.reservado, 0)), trim_scale(v.pendiente)),
                    ', ' order by pr.codigo_interno)
    into v_menos
    from comercial.v_pendientes_despacho v
    join gmp.productos pr on pr.id = v.producto_id
    left join (select producto_id, sum(cantidad - consumido) as reservado
                 from comercial.reservas_pt
                where pedido_id = p_pedido_id and not liberada
                group by producto_id) x on x.producto_id = v.producto_id
   where v.pedido_id = p_pedido_id and v.pendiente > coalesce(x.reservado, 0);
  v_obs := concat_ws(' · ',
                     coalesce(nullif(btrim(p_observacion), ''),
                              case when core.es_rol('VENTAS', 'ADMINISTRACION') then 'Despachado por Ventas'
                                   else 'Despachado por Despacho' end),
                     'Sale con menos: ' || v_menos,
                     -- NUEVO (2026-12-03)
                     case when v_pedido.estado not in ('CONFIRMADO', 'EN_PRODUCCION')
                          then format('Despachado a mano sin aprobar (estaba %s)', v_pedido.estado) end,
                     case when p_bajar_stock then 'Con baja de stock (ajuste)'
                          else 'El stock baja con la factura X' end);

  if p_bajar_stock then
    -- Como antes de D-factura-x-2: un despacho por depósito con reserva, cada
    -- producto sale por lo reservado (despachar_pedido descuenta el stock).
    for v_dep in
      select distinct d.id, d.numero
        from comercial.reservas_pt r
        join gmp.depositos d on d.id = r.deposito_id
       where r.pedido_id = p_pedido_id and not r.liberada and r.cantidad > r.consumido
    loop
      select jsonb_agg(jsonb_build_object('producto_id', x.producto_id,
                                          'cantidad', least(x.reservado, v.pendiente)))
        into v_renglones
        from (select producto_id, sum(cantidad - consumido) as reservado
                from comercial.reservas_pt
               where pedido_id = p_pedido_id and deposito_id = v_dep.id and not liberada
               group by producto_id) x
        join comercial.v_pendientes_despacho v
          on v.pedido_id = p_pedido_id and v.producto_id = x.producto_id
       where least(x.reservado, v.pendiente) > 0;
      continue when v_renglones is null;
      perform comercial.despachar_pedido(p_pedido_id, v_renglones, v_dep.numero, true, v_obs);
      v_n := v_n + 1;
    end loop;
    if v_n = 0 then
      raise exception 'El pedido % no tiene nada reservado para bajar del stock.', v_pedido.numero
        using errcode = 'check_violation';
    end if;
  else
    insert into comercial.despachos_pt (pedido_id, deposito_id, con_faltantes, observacion)
    values (p_pedido_id, comercial.deposito_de_venta(p_pedido_id), v_menos is not null, v_obs);
  end if;

  -- Lo que quedó reservado se libera y el pedido se cierra.
  update comercial.reservas_pt
     set liberada = true, liberada_en = now(), liberada_por = core.usuario_actual(),
         motivo_liberacion = format('Pedido %s despachado.', v_pedido.numero)
   where pedido_id = p_pedido_id and not liberada;
  if (select entregado_en from comercial.pedidos where id = p_pedido_id) is null then
    update comercial.pedidos
       set estado = 'CUMPLIDO', entregado_en = now(), entregado_por = core.usuario_actual()
     where id = p_pedido_id;
  end if;
  return greatest(v_n, 1);
end;
$function$;
