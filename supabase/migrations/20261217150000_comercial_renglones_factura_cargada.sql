-- ---------------------------------------------------------------------------
-- Propósito : Qué tiene cargado, por código, la factura vigente que
--             comercial.factura_ya_cargada reconoce como «esta misma»
--             (pedido del 2026-12-17). Con el PDF modificado en Holistor, la
--             pantalla muestra qué cambia (código, cargado, nuevo) para que
--             no se ignore una factura que sí cambió: así quedaron sin
--             descontar el monómero de las X 00100-00005862 y 00100-00005886.
--             Solo lee; el criterio de «misma factura» es el de siempre
--             (comercial.factura_vigente_igual).
-- Reglas    : D-factura-x-1, D-factura-repetida-diferencias-1.
-- Fecha     : 2026-12-17
-- ---------------------------------------------------------------------------

create or replace function comercial.renglones_factura_cargada(
  p_pdf_sha256 text, p_tipo text, p_emisor_cuit text, p_numero text)
returns table (codigo text, descripcion text, cantidad numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select upper(btrim(r.codigo)), min(r.descripcion), sum(r.cantidad)
    from comercial.facturas_x_renglones r
   where core.es_rol('DESPACHO', 'VENTAS', 'ADMINISTRACION', 'GERENCIA_PRODUCCION')
     and r.factura_id = comercial.factura_vigente_igual(p_pdf_sha256, p_tipo, p_emisor_cuit, p_numero)
   group by upper(btrim(r.codigo));
$$;

comment on function comercial.renglones_factura_cargada(text, text, text, text) is
  'Renglones por código de la factura vigente igual a la que se está por cargar (mismo criterio que '
  'factura_ya_cargada). Solo los roles que cargan facturas (2026-12-17).';

revoke execute on function comercial.renglones_factura_cargada(text, text, text, text) from public, anon;
grant execute on function comercial.renglones_factura_cargada(text, text, text, text) to authenticated;
