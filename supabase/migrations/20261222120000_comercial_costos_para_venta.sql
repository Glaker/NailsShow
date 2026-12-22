-- ---------------------------------------------------------------------------
-- Propósito : Ventas ve el costo unitario de cada producto en la planilla del
--             pedido mayorista (pedido del 2026-12-22). La función devuelve
--             solo el total por producto: el desglose, los costos de insumos,
--             los lotes y las compras siguen cerrados para Ventas, porque las
--             políticas de las tablas de costos no cambian.
-- Reglas    : D-ventas-ve-costos-1 (amplía D-38).
-- Fecha     : 2026-12-22
-- ---------------------------------------------------------------------------

create function comercial.costos_para_venta()
returns table (producto_id uuid, costo_unitario numeric)
language sql
stable
security definer
set search_path = ''
as $$
  select v.producto_id, v.costo_vigente
    from comercial.v_costo_producto v
   where (select core.es_rol('VENTAS', 'ADMINISTRACION', 'GERENCIA'))
     and v.costo_vigente is not null;
$$;

comment on function comercial.costos_para_venta() is
  'Costo vigente por código de producto, neto de IVA (el de un pack es del pack entero), para la planilla de '
  'venta. Solo el total, sin desglose. Ventas, Administración y Gerencia (D-ventas-ve-costos-1, 2026-12-22).';

revoke execute on function comercial.costos_para_venta() from public, anon;
grant execute on function comercial.costos_para_venta() to authenticated;
