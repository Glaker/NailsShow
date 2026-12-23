-- ---------------------------------------------------------------------------
-- Propósito : El batch record y la trazabilidad de la orden muestran también
--             los insumos descontados con la orden (comercial.orden_consumos,
--             desde 20261028120000). La vista solo miraba los del pedido y los
--             del etiquetado, y el documento decía «Sin consumos de insumos
--             registrados en el lote» habiéndolos.
-- Reglas    : §4.7 (batch record), RN-50. Solo lectura: no cambia ningún dato.
-- Fecha     : 2026-12-23
-- ---------------------------------------------------------------------------
-- La vista vigente (20261021120000) más una rama; mismas columnas y permisos.

create or replace view comercial.v_trazabilidad_orden
with (security_invoker = true) as
select po.orden_id,
       'INSUMO'::text as sentido,
       m.ocurrido_en as momento,
       i.codigo_interno,
       i.nombre as articulo,
       -m.cantidad as cantidad,
       l.unidad,
       l.numero_registro_interno as lote_interno,
       l.lote_proveedor,
       r.numero as recepcion,
       coalesce(pr.razon_social, 'Saldo de apertura') as contraparte,
       p.numero as pedido
  from comercial.pedido_ordenes po
  join comercial.pedidos p on p.id = po.pedido_id
  join comercial.pedido_consumos c on c.pedido_id = p.id
  join comercial.movimientos_stock m
    on m.documento_tipo = 'PEDIDO_CONSUMO' and m.documento_id = c.id and m.anula_a_movimiento_id is null
   and not exists (select 1 from comercial.movimientos_stock x where x.anula_a_movimiento_id = m.id)
  join gmp.lotes_insumo l on l.id = m.lote_insumo_id
  join gmp.insumos_catalogo i on i.id = l.insumo_id
  left join gmp.recepciones r on r.id = l.recepcion_id
  left join gmp.proveedores pr on pr.id = r.proveedor_id
union all
select po.orden_id,
       'INSUMO'::text,
       m.ocurrido_en,
       i.codigo_interno,
       i.nombre,
       round(-m.cantidad * pe.cantidad / e.cantidad, 4),
       l.unidad,
       l.numero_registro_interno,
       l.lote_proveedor,
       r.numero,
       coalesce(pr.razon_social, 'Saldo de apertura'),
       p.numero
  from comercial.pedido_ordenes po
  join comercial.pedidos p on p.id = po.pedido_id
  join comercial.pedido_etiquetados pe on pe.pedido_id = p.id
  join comercial.etiquetados e on e.id = pe.etiquetado_id
  join comercial.etiquetado_consumos ec on ec.etiquetado_id = e.id
  join comercial.movimientos_stock m
    on m.documento_tipo = 'ETIQUETADO_CONSUMO' and m.documento_id = ec.id and m.anula_a_movimiento_id is null
   and not exists (select 1 from comercial.movimientos_stock x where x.anula_a_movimiento_id = m.id)
  join gmp.lotes_insumo l on l.id = m.lote_insumo_id
  join gmp.insumos_catalogo i on i.id = l.insumo_id
  left join gmp.recepciones r on r.id = l.recepcion_id
  left join gmp.proveedores pr on pr.id = r.proveedor_id
union all
select m.orden_id,
       'DESPACHO'::text,
       m.ocurrido_en,
       pd.codigo_interno,
       pd.nombre,
       -m.cantidad,
       'u'::text,
       o.numero_lote,
       null::text,
       dep.numero,
       coalesce(p.cliente, 'Venta sin pedido'),
       p.numero
  from comercial.movimientos_pt m
  join gmp.ordenes_produccion o on o.id = m.orden_id
  join gmp.productos pd on pd.id = m.producto_id
  join gmp.depositos dep on dep.id = m.deposito_id
  left join comercial.pedidos p on m.documento_tipo = 'PEDIDO' and p.id = m.documento_id
 where m.tipo = 'SALIDA_VENTA'
union all
select po.orden_id,
       'DESPACHO'::text,
       m.ocurrido_en,
       pd.codigo_interno,
       pd.nombre,
       -m.cantidad,
       'u'::text,
       null::text,
       null::text,
       dep.numero,
       p.cliente,
       p.numero
  from comercial.pedido_ordenes po
  join comercial.pedidos p on p.id = po.pedido_id
  join comercial.movimientos_pt m
    on m.documento_tipo = 'PEDIDO' and m.documento_id = p.id and m.tipo = 'SALIDA_VENTA' and m.orden_id is null
  join gmp.productos pd on pd.id = m.producto_id
  join gmp.depositos dep on dep.id = m.deposito_id
union all
-- NUEVO (2026-12-23): lo que se descontó con la orden misma.
select oc.orden_id,
       'INSUMO'::text,
       m.ocurrido_en,
       i.codigo_interno,
       i.nombre,
       -m.cantidad,
       l.unidad,
       l.numero_registro_interno,
       l.lote_proveedor,
       r.numero,
       coalesce(pr.razon_social, 'Saldo de apertura'),
       null::text
  from comercial.orden_consumos oc
  join comercial.movimientos_stock m
    on m.documento_tipo = 'ORDEN_CONSUMO' and m.documento_id = oc.id and m.anula_a_movimiento_id is null
   and not exists (select 1 from comercial.movimientos_stock x where x.anula_a_movimiento_id = m.id)
  join gmp.lotes_insumo l on l.id = m.lote_insumo_id
  join gmp.insumos_catalogo i on i.id = l.insumo_id
  left join gmp.recepciones r on r.id = l.recepcion_id
  left join gmp.proveedores pr on pr.id = r.proveedor_id;
