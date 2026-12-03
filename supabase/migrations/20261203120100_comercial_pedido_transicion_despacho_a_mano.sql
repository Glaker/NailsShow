-- ---------------------------------------------------------------------------
-- Propósito : Que el despacho a mano (20261203120000) pueda cerrar un pedido
--             de venta que no estaba aprobado: de BORRADOR, ESPERANDO_FECHA o
--             FECHA_PROPUESTA a CUMPLIDO, solo si queda entregado. El resto
--             de las transiciones no cambia. Copia de la vigente; el cambio
--             está marcado NUEVO.
-- Reglas    : RN-50 (auditado), D-factura-x-1. Pedido de Ventas (Mati),
--             aprobado por el codirector técnico.
-- Fecha     : 2026-12-03
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION comercial.fn_pedido_transicion()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if old.estado in ('CUMPLIDO', 'CANCELADO') then
    -- Pago, forma de pago y observación se marcan después de cerrar.
    if (to_jsonb(new) - 'estado_pago' - 'forma_pago' - 'observaciones')
       = (to_jsonb(old) - 'estado_pago' - 'forma_pago' - 'observaciones') then
      return new;
    end if;
    -- Un pedido cancelado todavía se puede marcar borrado (20260924170000).
    if old.estado = 'CANCELADO' and old.eliminado_en is null and new.eliminado_en is not null
       and (to_jsonb(new) - 'eliminado_en' - 'eliminado_por' - 'motivo_eliminacion')
         = (to_jsonb(old) - 'eliminado_en' - 'eliminado_por' - 'motivo_eliminacion') then
      return new;
    end if;
    -- Un pedido terminado todavía se puede marcar entregado (20260925100000).
    if old.entregado_en is null and new.entregado_en is not null
       and (to_jsonb(new) - 'entregado_en' - 'entregado_por')
         = (to_jsonb(old) - 'entregado_en' - 'entregado_por') then
      return new;
    end if;
    if old.cliente_id is null and new.cliente_id is not null
       and (to_jsonb(new) - 'cliente_id') = (to_jsonb(old) - 'cliente_id') then
      return new;
    end if;
    raise exception 'El pedido % está cerrado (%) y no se modifica.', old.numero, old.estado
      using errcode = 'restrict_violation';
  end if;

  -- NUEVO: un pedido no cambia de venta a producción ni al revés, en ningún
  -- estado. Si se pudiera en borrador, dos PATCH (es_venta=false y después
  -- CONFIRMADO) salteaban la fecha de GP y la foto (revisión del 2026-10-19).
  -- Ningún circuito lo cambia: la central de Ventas lo crea ya de venta.
  if new.es_venta is distinct from old.es_venta then
    raise exception 'El pedido % no cambia de venta a producción ni al revés: se carga de nuevo.', old.numero
      using errcode = 'check_violation';
  end if;

  if new.estado is distinct from old.estado then
    if not (
         (old.estado = 'BORRADOR'        and new.estado in ('CONFIRMADO', 'ESPERANDO_FECHA', 'CANCELADO'))
      or (old.estado = 'ESPERANDO_FECHA' and new.estado in ('FECHA_PROPUESTA', 'BORRADOR', 'CANCELADO'))
      or (old.estado = 'FECHA_PROPUESTA' and new.estado in ('CONFIRMADO', 'ESPERANDO_FECHA', 'BORRADOR', 'CANCELADO'))
      or (old.estado = 'CONFIRMADO'      and new.estado in ('BORRADOR', 'EN_PRODUCCION', 'CUMPLIDO', 'CANCELADO'))
      or (old.estado = 'EN_PRODUCCION'   and new.estado in ('CUMPLIDO', 'CANCELADO'))
      -- NUEVO (2026-12-03): despachado a mano, sin aprobar. Solo un pedido de
      -- venta y solo marcándolo entregado (despachar_pedido_reservado).
      or (old.es_venta and old.estado in ('BORRADOR', 'ESPERANDO_FECHA', 'FECHA_PROPUESTA')
          and new.estado = 'CUMPLIDO' and new.entregado_en is not null)
    ) then
      raise exception 'Un pedido no pasa de % a %.', old.estado, new.estado
        using errcode = 'check_violation';
    end if;

    -- NUEVO (P3): un surtido sin asignar no sale de BORRADOR, salvo para cancelar.
    if old.estado = 'BORRADOR' and new.estado <> 'CANCELADO'
       and exists (select 1 from comercial.pedido_cajas
                    where pedido_id = new.id and opcion = 'SURTIDO' and not anulado and asignado_en is null) then
      raise exception 'El pedido % tiene un surtido sin repartir entre los aromas.', old.numero
        using errcode = 'check_violation';
    end if;

    if new.estado = 'CONFIRMADO'
       and not exists (select 1 from comercial.pedido_renglones where pedido_id = new.id and not anulado) then
      raise exception 'No se envía a producción un pedido sin productos.'
        using errcode = 'check_violation';
    end if;

    -- NUEVO: se pide fecha para un pedido con productos.
    if new.estado = 'ESPERANDO_FECHA'
       and not exists (select 1 from comercial.pedido_renglones where pedido_id = new.id and not anulado) then
      raise exception 'No se pide fecha para un pedido sin productos.'
        using errcode = 'check_violation';
    end if;

    -- NUEVO: la fecha la espera solo un pedido de venta.
    if new.estado = 'ESPERANDO_FECHA' and not new.es_venta then
      raise exception 'Solo un pedido de venta espera fecha de Gerencia de Producción.'
        using errcode = 'check_violation';
    end if;

    -- NUEVO: a FECHA_PROPUESTA se llega guardando la propuesta.
    if new.estado = 'FECHA_PROPUESTA'
       and not exists (select 1 from comercial.propuestas_fecha
                        where pedido_id = new.id and propuesta_en = now()) then
      raise exception 'La fecha la propone Gerencia de Producción.'
        using errcode = 'check_violation';
    end if;

    -- NUEVO: un pedido de venta se aprueba con fecha propuesta y foto.
    if new.estado = 'CONFIRMADO' and (old.es_venta or new.es_venta)
       and (old.estado <> 'FECHA_PROPUESTA'
            or not exists (select 1 from comercial.fotos_pedido
                            where pedido_id = new.id and aprobada_en = now())) then
      raise exception 'El pedido % se aprueba con la fecha que propuso Gerencia de Producción.', old.numero
        using errcode = 'check_violation';
    end if;

    -- Entregado desde stock: no se produjo, no hay consumo (20260925100000).
    if new.estado = 'CUMPLIDO' and new.entregado_en is null
       and not exists (select 1 from comercial.pedido_consumos where pedido_id = new.id) then
      raise exception 'Un pedido se termina con «Terminado», que registra lo consumido y baja el stock.'
        using errcode = 'check_violation';
    end if;
  end if;

  return new;
end;
$function$;
