-- ---------------------------------------------------------------------------
-- Propósito : El HUMECTANTE PAZ 240 ml (372) tenía en su lista de materiales las
--             etiquetas del AMOR 240 ml (370ET frente y 370ETD dorso), desde la
--             carga de la planilla de costos del 2026-09-23 (C.V.D. K714, filas
--             717 y 718). La tanda 1 de OP-2026-0029 (25/11) descontó 344 de
--             cada una en lugar de las del Paz (372ET y 372ETD).
--             1. La lista del 372 pasa a llevar 372ET y 372ETD; las del Amor
--                quedan inactivas.
--             2. Se anulan las dos bajas de etiqueta Amor de OP-2026-0029.
--             3. Se registra la baja de 344 etiquetas Paz de frente y 344 de
--                dorso para esa tanda, del lote con saldo (el mismo que habría
--                elegido comercial.descontar_insumo_orden).
-- Reglas    : RN-54 (el movimiento no se edita: se anula con su inverso
--             vinculado), RN-50 (queda en core.auditoria), 20260930130000
--             (quitar = activo false).
-- Fecha     : 2026-12-18
-- ---------------------------------------------------------------------------
--
-- El 371 (Aire 240 ml) tenía el mismo error y Nazarena lo corrigió desde la app
-- el 2026-12-18; ese producto nunca descontó etiqueta Amor. Ningún otro producto
-- activo lleva una etiqueta de otra variante (consulta del 2026-12-18; los
-- pigmentos comparten 142ETT a propósito).
--
-- Saldos: 370ET 147 → 491, 370ETD 290 → 634, 372ET 1.622 → 1.278,
-- 372ETD 1.678 → 1.334.
--
-- La baja de 3. se escribe directo y no con descontar_insumo_orden, que exige
-- Gerencia de Producción: la corrección la firma Dirección Técnica.
--
-- Pedido del codirector técnico (2026-12-18), a partir del aviso de Nazarena.
-- Guardas: si algo no está como se describe, no se toca nada.

do $$
declare
  v_dt     uuid;
  v_orden  uuid;
  v_paz    uuid;
  v_n      integer;
  v_id     uuid;
  v_ins    text;
  v_cons   uuid;
  v_lote   record;
  v_motivo constant text :=
    'Corrección: el HUMECTANTE PAZ 240 ml tenía en su lista las etiquetas del AMOR 240 ml. La tanda 1 de OP-2026-0029 '
    'llevó etiquetas Paz. Pedido del codirector técnico, 2026-12-18.';
begin
  select id into v_dt
    from core.usuarios
   where email = 'salta.agustin@gmail.com' and rol = 'DIRECCION_TECNICA' and activo;
  if v_dt is null then
    raise exception 'No está activa la cuenta de Dirección Técnica suplente (salta.agustin@gmail.com).';
  end if;
  perform set_config(
    'request.jwt.claims',
    json_build_object('usuario_id', v_dt::text, 'rol', 'DIRECCION_TECNICA',
                      'roles', json_build_array('DIRECCION_TECNICA'))::text,
    true
  );

  select id into v_paz from gmp.productos where codigo_interno = '372' and nombre = 'HUMECTANTE PAZ 240ml.';
  select id into v_orden from gmp.ordenes_produccion where numero = 'OP-2026-0029' and producto_id = v_paz;
  if v_paz is null or v_orden is null then
    raise exception 'No están el producto 372 o la orden OP-2026-0029.';
  end if;

  -- 1. Lista de materiales.
  update gmp.materiales_acondicionamiento ma
     set activo = false
    from gmp.insumos_catalogo i
   where i.id = ma.insumo_id and ma.producto_id = v_paz and ma.activo
     and i.codigo_interno in ('370ET', '370ETD');
  get diagnostics v_n = row_count;
  if v_n <> 2 then
    raise exception 'Se esperaban 2 etiquetas Amor activas en el 372 y hay %.', v_n;
  end if;
  insert into gmp.materiales_acondicionamiento (producto_id, insumo_id, cantidad_por_unidad, merma, activo, origen, rol)
  select v_paz, i.id, 1, 0, true, 'Corrección 2026-12-18: reemplaza a ' || replace(i.codigo_interno, '372', '370'), 'ETIQUETA'
    from gmp.insumos_catalogo i
   where i.codigo_interno in ('372ET', '372ETD');
  get diagnostics v_n = row_count;
  if v_n <> 2 then
    raise exception 'No están las etiquetas 372ET y 372ETD.';
  end if;

  -- 2. Anular las bajas de etiqueta Amor de la tanda.
  v_n := 0;
  foreach v_id in array array[
    'a88468e0-e1e2-4361-a6c3-da8c7201707e',  -- 370ET  −344
    '8e3b828a-047e-4b04-bf55-7486c7bcd310'   -- 370ETD −344
  ]::uuid[]
  loop
    if not exists (
      select 1
        from comercial.movimientos_stock m
        join comercial.orden_consumos c on c.id = m.documento_id
        join gmp.insumos_catalogo i on i.id = c.insumo_id
       where m.id = v_id and m.tipo = 'SALIDA_CONSUMO_PRODUCCION' and m.cantidad = -344
         and c.orden_id = v_orden and c.tanda_numero = 1 and i.codigo_interno in ('370ET', '370ETD')
    ) then
      raise exception 'El movimiento % no es la baja de etiqueta Amor de OP-2026-0029.', v_id;
    end if;
    perform comercial.anular_movimiento(v_id, v_motivo);
    v_n := v_n + 1;
  end loop;

  -- 3. Baja de las etiquetas Paz, como la registra una tanda.
  foreach v_ins in array array['372ET', '372ETD'] loop
    insert into comercial.orden_consumos (orden_id, tanda_numero, insumo_id, unidad, cantidad)
    select v_orden, 1, i.id, 'UNIDAD', 344 from gmp.insumos_catalogo i where i.codigo_interno = v_ins
    returning id into v_cons;
    select s.lote_insumo_id, s.deposito_id, s.articulo_id into v_lote
      from comercial.v_saldos_stock s
      join gmp.lotes_insumo l on l.id = s.lote_insumo_id
     where s.articulo_id = comercial.articulo_de_insumo((select insumo_id from comercial.orden_consumos where id = v_cons))
       and s.saldo >= 344 and l.tercero_id is null and l.unidad = 'UNIDAD'
       and gmp.lote_consumible(s.lote_insumo_id)
     order by l.plazo_validez nulls last, l.creado_en
     limit 1;
    if v_lote.lote_insumo_id is null then
      raise exception 'No hay un lote de % con 344 unidades.', v_ins;
    end if;
    insert into comercial.movimientos_stock
      (articulo_id, lote_insumo_id, deposito_id, tipo, cantidad, motivo, documento_tipo, documento_id)
    values
      (v_lote.articulo_id, v_lote.lote_insumo_id, v_lote.deposito_id, 'SALIDA_CONSUMO_PRODUCCION', -344,
       'Orden OP-2026-0029, tanda 1. ' || v_motivo, 'ORDEN_CONSUMO', v_cons);
  end loop;
end;
$$;
