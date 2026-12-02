-- ---------------------------------------------------------------------------
-- Propósito : Actualizar una factura de venta ya cargada con la versión que se
--             modificó después en Holistor (mismo comprobante, otro PDF). Pasa
--             seguido: Johanna factura una parte de un pedido, entra mercadería
--             y completa la misma factura en vez de hacer otra. Hasta ahora la
--             carga la rechazaba por repetida.
--             En una sola transacción: se anula la factura vigente con ese
--             comprobante (anular_factura_venta: queda con quién, cuándo y por
--             qué, y su stock vuelve con movimientos inversos) y se carga la
--             nueva (cargar_factura_x con pedido, cargar_factura_venta sin).
--             Si la carga nueva falla, la anulación tampoco queda.
-- Reglas    : Invariantes 1 y 8 (la factura vieja no se edita ni se borra: se
--             anula; el stock se corrige con movimientos inversos), RN-54,
--             RN-50 (auditado). D-factura-x-1 / D-factura-x-2. Pedido del
--             2026-12-01 (Administración, para Despacho).
-- Fecha     : 2026-12-02
-- ---------------------------------------------------------------------------

create or replace function comercial.actualizar_factura_venta(p_factura jsonb, p_pedido_id uuid default null)
  returns jsonb
  language plpgsql
  security definer
  set search_path to ''
as $$
declare
  v_vieja comercial.facturas_x%rowtype;
begin
  if not core.es_rol('DESPACHO', 'VENTAS', 'ADMINISTRACION', 'GERENCIA_PRODUCCION') then
    raise exception 'Actualizar una factura es de Despacho, Ventas, Administración o Gerencia de Producción.'
      using errcode = 'insufficient_privilege';
  end if;

  -- El mismo criterio que factura_ya_cargada para «mismo comprobante».
  select f.* into v_vieja
    from comercial.facturas_x f
   where f.anulada_en is null
     and f.emisor_cuit = coalesce(btrim(p_factura ->> 'emisor_cuit'), '')
     and f.tipo = upper(coalesce(nullif(btrim(p_factura ->> 'tipo'), ''), 'X'))
     and f.numero_normalizado = comercial.numero_comprobante_normalizado(p_factura ->> 'numero')
   order by f.cargada_en
   limit 1
   for update;
  if not found then
    raise exception 'No hay una factura cargada con ese comprobante para actualizar.'
      using errcode = 'check_violation';
  end if;
  if v_vieja.pdf_sha256 = p_factura ->> 'pdf_sha256' then
    raise exception 'Es el mismo PDF que ya está cargado: no hay nada que actualizar.'
      using errcode = 'check_violation';
  end if;

  perform comercial.anular_factura_venta(
    v_vieja.id,
    'Reemplazada por la versión modificada del mismo comprobante (actualizar factura).');

  if p_pedido_id is not null then
    return comercial.cargar_factura_x(p_pedido_id, p_factura);
  end if;
  return comercial.cargar_factura_venta(p_factura);
end;
$$;

comment on function comercial.actualizar_factura_venta(jsonb, uuid) is
  'Anula la factura vigente con el mismo comprobante y carga la versión nueva, en una transacción (invariantes 1 y 8, RN-54).';

revoke execute on function comercial.actualizar_factura_venta(jsonb, uuid) from public, anon;
grant execute on function comercial.actualizar_factura_venta(jsonb, uuid) to authenticated;
