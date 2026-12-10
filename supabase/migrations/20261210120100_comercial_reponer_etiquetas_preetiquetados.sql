-- ---------------------------------------------------------------------------
-- Propósito : Devolver al stock las etiquetas que las tandas descontaron por
--             envases que ya llegaban etiquetados (error corregido en
--             20261210100000). Físicamente esas etiquetas nunca se usaron:
--             siguen en la estantería; solo faltaba que el sistema lo supiera.
--             Pedido del 2026-12-10.
--             · Por producto, las unidades de más son las que la corrección
--               de 20261210100000 tomó del desglose (la mayor por producto,
--               como hace registrar_tanda). Cada etiqueta del producto
--               (rol ETIQUETA) se descontó esas veces × su cantidad por unidad.
--             · Se repone con ENTRADA_AJUSTE (ERROR_DE_REGISTRO) en el mismo
--               lote y depósito de donde salió, empezando por la tanda más
--               reciente y sin pasarse de lo que esa tanda descontó.
--             · Los consumos originales no se tocan (invariantes 1 y 8).
-- Reglas    : Invariante 8 (corrección con movimiento nuevo), RN-54,
--             D-insumos-etiquetados-1.
-- Fecha     : 2026-12-10
-- ---------------------------------------------------------------------------

do $$
declare
  v_dt    uuid;
  r       record;
  m       record;
  v_resta numeric;
  v_toma  numeric;
begin
  select id into v_dt from core.usuarios where email = 'salta.agustin@gmail.com' and rol = 'DIRECCION_TECNICA' and activo;
  if v_dt is null then
    return;  -- base sin la cuenta de DT (pruebas): no hay qué reponer
  end if;
  if exists (select 1 from comercial.movimientos_stock where motivo like '%(20261210120100)%') then
    return;  -- ya repuesto
  end if;
  perform set_config('request.jwt.claims',
    json_build_object('usuario_id', v_dt::text, 'rol', 'DIRECCION_TECNICA',
                      'roles', json_build_array('DIRECCION_TECNICA'))::text, true);

  -- Lo que queda por devolver de cada movimiento de consumo: una tanda de
  -- hermanos puede aparecer para más de un producto (etiqueta compartida).
  create temp table _queda on commit drop as
    select c.id, -c.cantidad as queda
      from comercial.movimientos_stock c
     where c.documento_tipo = 'ORDEN_CONSUMO' and c.tipo = 'SALIDA_CONSUMO_PRODUCCION' and c.anula_a_movimiento_id is null
       and not exists (select 1 from comercial.movimientos_stock x where x.anula_a_movimiento_id = c.id);

  for r in
    with corr as (
      select e.producto_id,
             max((regexp_match(e.observacion, '^Corrección: (\d+) usados'))[1]::int) as exceso,
             min(to_date((regexp_match(e.observacion, 'del (\d\d/\d\d) al'))[1] || '/2026', 'DD/MM/YYYY')) as desde
        from comercial.insumos_etiquetados e
       where e.observacion like '%(20261210100000).'
       group by e.producto_id
    )
    select c.producto_id, c.desde, ma.insumo_id, p.codigo_interno,
           (c.exceso * ma.cantidad_por_unidad)::numeric as reponer
      from corr c
      join gmp.materiales_acondicionamiento ma on ma.producto_id = c.producto_id and ma.activo and ma.rol = 'ETIQUETA'
      join gmp.productos p on p.id = c.producto_id
     order by p.codigo_interno
  loop
    v_resta := r.reponer;
    for m in
      select mv.id, mv.articulo_id, mv.lote_insumo_id, mv.deposito_id, q.queda, o.numero, t.numero as tanda
        from comercial.orden_consumos oc
        join gmp.orden_tandas t on t.orden_id = oc.orden_id and t.numero = oc.tanda_numero and t.producto_id = r.producto_id
        join gmp.ordenes_produccion o on o.id = oc.orden_id
        join comercial.movimientos_stock mv on mv.documento_tipo = 'ORDEN_CONSUMO' and mv.documento_id = oc.id
        join _queda q on q.id = mv.id
       where oc.insumo_id = r.insumo_id and oc.tanda_numero is not null and t.fecha >= r.desde and q.queda > 0
       order by t.fecha desc, mv.ocurrido_en desc
    loop
      exit when v_resta <= 0;
      v_toma := least(v_resta, m.queda);
      insert into comercial.movimientos_stock
        (articulo_id, lote_insumo_id, deposito_id, tipo, cantidad, motivo_tipo, motivo)
      values
        (m.articulo_id, m.lote_insumo_id, m.deposito_id, 'ENTRADA_AJUSTE', v_toma, 'ERROR_DE_REGISTRO',
         format('Devolución: la orden %s, tanda %s, descontó etiquetas del producto %s por envases que ya venían etiquetados (20261210120100).',
                m.numero, m.tanda, r.codigo_interno));
      update _queda set queda = queda - v_toma where id = m.id;
      v_resta := v_resta - v_toma;
    end loop;
  end loop;
end;
$$;
