-- Propósito: cierra lo que encontró la revisión de 20261223180000 antes de usarla:
--            1. el pedido se bloquea antes de mirar si su stock ya bajó: dos
--               emisiones a la vez no lo bajan dos veces;
--            2. con una X vigente, la electrónica lleva esas mismas cantidades; y
--               no se emite una X si hay una electrónica en curso o sin descontar:
--               nada queda facturado sin bajar del stock;
--            3. un problema de stock (candado o saldo negativo) no frena el
--               registro del CAE;
--            4. el punto 101 es solo de la app; no se emite una X de un pedido
--               sin aprobar; Gerencia también ve si una factura está repetida y
--               carga notas de crédito X.
-- Reglas:    RN-51, RN-54, RN-55, RN-56. D-factura-x-app-1.
-- Fecha:     2026-12-23

-- ---------------------------------------------------------------------------
-- 1. Gerencia: lo que faltaba. Si la lista no es la esperada, falla.
-- ---------------------------------------------------------------------------
do $$
declare
  f     text;
  v_def text;
  v_old constant text := $r$core.es_rol('DESPACHO', 'VENTAS', 'ADMINISTRACION', 'GERENCIA_PRODUCCION')$r$;
  v_new constant text := $r$core.es_rol('DESPACHO', 'VENTAS', 'ADMINISTRACION', 'GERENCIA_PRODUCCION', 'GERENCIA')$r$;
begin
  for f in
    select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'comercial'
       and p.proname in ('factura_ya_cargada', 'renglones_factura_cargada', 'cargar_nota_credito_x')
  loop
    v_def := pg_get_functiondef(f::regprocedure);
    if position(v_old in v_def) = 0 then
      raise exception '% no tiene la lista de roles esperada.', f;
    end if;
    execute replace(v_def, v_old, v_new);
  end loop;

  -- emitir_factura_x: pedido aprobado y sin una electrónica que todavía deba su stock.
  v_def := pg_get_functiondef('comercial.emitir_factura_x(uuid,jsonb,jsonb,text,uuid,text,text)'::regprocedure);
  if position($r$v_pedido.estado in ('BORRADOR', 'CANCELADO')$r$ in v_def) = 0
     or position($r$    if p_cantidades is null then$r$ in v_def) = 0 then
    raise exception 'comercial.emitir_factura_x no es la esperada.';
  end if;
  v_def := replace(v_def, $r$v_pedido.estado in ('BORRADOR', 'CANCELADO')$r$,
                   $r$v_pedido.estado in ('BORRADOR', 'CANCELADO', 'ESPERANDO_FECHA', 'FECHA_PROPUESTA')$r$);
  v_def := replace(v_def, $r$    if p_cantidades is null then$r$, $r$    if comercial.fn_electronica_debe_stock(p_pedido_id) then
      raise exception 'El pedido tiene una factura de ARCA en curso o que todavía no bajó el stock: resolvela primero en el pedido.'
        using errcode = 'check_violation';
    end if;
    if p_cantidades is null then$r$);
  execute v_def;
end;
$$;

create function comercial.fn_electronica_debe_stock(p_pedido_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (
    select 1 from comercial.facturas f
     where f.pedido_id = p_pedido_id and f.ambiente = 'PRODUCCION' and f.comprobante = 'FACTURA'
       and (f.estado = 'PENDIENTE'
            or (f.estado = 'AUTORIZADA'
                and not exists (select 1 from comercial.facturas nc
                                 where nc.factura_asociada_id = f.id and nc.estado = 'AUTORIZADA')
                and not exists (select 1 from comercial.facturas_x x
                                 where x.pedido_id = f.pedido_id and x.anulada_en is null and x.comprobante = 'FACTURA'))));
$$;
comment on function comercial.fn_electronica_debe_stock(uuid) is
  'El pedido tiene una electrónica de producción sin respuesta de ARCA, o autorizada y vigente sin baja de stock.';
revoke execute on function comercial.fn_electronica_debe_stock(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. La electrónica: mismas cantidades que la X, o que la que está en curso
-- ---------------------------------------------------------------------------
create or replace function comercial.preparar_factura_venta(p_pedido_id uuid, p_emisor_id uuid, p_cantidades jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pendiente uuid;
begin
  -- Los mismos candados y en el mismo orden que emitir_factura_x.
  perform pg_advisory_xact_lock(hashtextextended('factura|' || p_pedido_id::text, 0));
  perform 1 from comercial.pedidos where id = p_pedido_id for update;
  perform comercial.fn_fijar_cantidades_factura(p_pedido_id, p_cantidades);
  if p_cantidades is not null then
    if exists (select 1 from comercial.facturas_x x
                where x.pedido_id = p_pedido_id and x.anulada_en is null and x.comprobante = 'FACTURA')
       and exists (select 1 from comercial.renglones_por_facturar(p_pedido_id) r
                    where least(r.pedido, r.facturado) <> coalesce((p_cantidades ->> r.producto_id::text)::numeric, 0)) then
      raise exception 'El pedido ya tiene una factura de venta que bajó el stock: la de ARCA lleva esas mismas cantidades.'
        using errcode = 'check_violation';
    end if;
    select f.id into v_pendiente from comercial.facturas f
     where f.pedido_id = p_pedido_id and f.comprobante = 'FACTURA' and f.estado = 'PENDIENTE' limit 1;
    if v_pendiente is not null
       and exists (select 1 from comercial.renglones_por_facturar(p_pedido_id) r
                    where coalesce((select sum(fr.cantidad) from comercial.factura_renglones fr
                                     where fr.factura_id = v_pendiente and fr.codigo = r.codigo), 0)
                          <> coalesce((p_cantidades ->> r.producto_id::text)::numeric, 0)) then
      raise exception 'Ya hay una factura en curso con otras cantidades: recargá la página y tocá «Reintentar emisión».'
        using errcode = 'check_violation';
    end if;
  end if;
  return comercial.preparar_factura(p_pedido_id, p_emisor_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. La baja de stock mira con el pedido bloqueado
-- ---------------------------------------------------------------------------
do $$
declare
  v_def text := pg_get_functiondef('comercial.descontar_stock_factura(uuid)'::regprocedure);
  v_old constant text := $r$  if exists (select 1 from comercial.facturas_x x$r$;
begin
  if (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old) <> 1 then
    raise exception 'comercial.descontar_stock_factura no es la esperada.';
  end if;
  execute replace(v_def, v_old, $r$  perform 1 from comercial.pedidos where id = f.pedido_id for update;
$r$ || v_old);
end;
$$;

create or replace function comercial.fn_factura_autorizada_stock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_x uuid;
begin
  begin
    -- Esperar un candado hasta el límite de la consulta haría perder el CAE.
    perform set_config('lock_timeout', '3s', true);
    if new.comprobante = 'FACTURA' then
      perform 1 from comercial.pedidos p where p.id = new.pedido_id and p.es_venta for update;
      if found and not exists (select 1 from comercial.facturas_x x
                                where x.pedido_id = new.pedido_id and x.anulada_en is null and x.comprobante = 'FACTURA') then
        perform comercial.descontar_stock_factura(new.id);
      end if;
    else
      select e.factura_x_id into v_x
        from comercial.facturas_x_emitidas e
        join comercial.facturas_x x on x.id = e.factura_x_id and x.anulada_en is null
       where e.factura_id = new.factura_asociada_id;
      if v_x is not null then
        perform comercial.anular_factura_venta(v_x, 'Nota de crédito: ' || coalesce(new.motivo, 'sin motivo'));
      end if;
    end if;
    -- El control de saldo es diferido: acá, para que falle dentro de este bloque
    -- y no al confirmar, cuando ya se llevaría puesto el CAE.
    set constraints comercial.trg_stock_pt_no_negativo immediate;
    set constraints comercial.trg_stock_pt_no_negativo deferred;
  exception when others then
    raise warning 'La factura % quedó autorizada, pero su stock no se movió: %', new.id, sqlerrm;
  end;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. El punto 101 lo numera la app
-- ---------------------------------------------------------------------------
create function comercial.fn_factura_x_punto_app()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if split_part(new.numero, '-', 2)::integer
     > (select c.ultimo from comercial.contadores_factura_x c where c.punto_venta = 101) then
    raise exception 'El punto de venta 101 es de la app: esa factura X no se emitió.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke execute on function comercial.fn_factura_x_punto_app() from public, anon, authenticated;
create trigger trg_facturas_x_punto_app before insert on comercial.facturas_x
  for each row when (new.tipo = 'X' and new.comprobante = 'FACTURA' and new.numero ~ '^0*101-[0-9]{1,8}$')
  execute function comercial.fn_factura_x_punto_app();
