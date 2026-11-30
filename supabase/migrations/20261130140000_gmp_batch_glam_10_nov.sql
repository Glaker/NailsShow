-- ---------------------------------------------------------------------------
-- Propósito : Registrar en el sistema el batch record de tres lotes de Glam
--             del 10/11/2026 que se hicieron fuera de la app: ACEITE DE
--             CUTICULAS GLAM 8ml (240 u.), pH PREPARADOR DE UÑAS NATURALES
--             GLAM 8 ml (232 u.) y ABLANDADOR DE CUTICULAS GLAM 8ml (408 u.).
--             El granel es de fabricación propia, ya envasado; en estos lotes
--             solo se etiquetó y se hizo control de calidad. Da de alta los
--             productos de Glam y su fórmula (borrador), abre las órdenes,
--             registra y controla las nueve etapas (las que no se hicieron,
--             como «no aplica» con su motivo), las termina y las libera.
-- Reglas    : §4.7 (orden y batch record, R.40.27.1: etapas «no aplica»),
--             §3.4 (realizó y controló la misma persona: queda marcado),
--             RN-50 (auditoría), invariante 1 (nada se edita: se agrega).
--             Pedido del codirector técnico del 2026-11-30, a su nombre.
-- Fecha     : 2026-11-30
-- ---------------------------------------------------------------------------
--
-- CARGA POSTERIOR. Las marcas de tiempo de las etapas las pone la base
-- (now()): quedan con la fecha de carga. La fecha real del etiquetado y del
-- control (10/11/2026) es la jornada de la orden y se dice en cada etapa.
--
-- QUÉ NO SE INVENTA. No hay pesadas, elaboración ni envasado en estos lotes:
-- van «no aplica». El control de calidad fue visual (aspecto, color, olor,
-- envase, cierre y rotulado) y se midió pH solo en el ablandador (11,6). Sin
-- especificación cargada para estos productos, los resultados van en las
-- observaciones de CC_PT. No se registró contramuestra ni cantidad de
-- muestras: se dice así.
--
-- FÓRMULAS. Quedan en BORRADOR. Solo el pH lleva componentes: es el PREP de
-- Nail Show. Un componente exige su %, y del aceite no se cargó el detalle
-- ni del ablandador el % de CMC: esas dos quedan sin componentes y la
-- composición conocida va en las observaciones de la orden.
--
-- En una base reconstruida sin la cuenta del codirector no hace nada.

do $$
declare
  v_dt     uuid;
  v_glam   uuid;
  v_prep   uuid;
  v_prod   uuid;
  v_f      uuid;
  v_o      uuid;
  v_carga  constant text := 'Carga posterior (2026-11-30) de lo hecho el 10/11/2026. ';
  v_granel constant text := 'Granel de fabricación propia, recibido ya envasado: en este lote solo se etiquetó y se controló.';
  r        record;
begin
  select id into v_dt from core.usuarios
   where email = 'salta.agustin@gmail.com' and rol = 'DIRECCION_TECNICA' and activo;
  if v_dt is null then
    raise notice 'Sin la cuenta del codirector técnico: no se carga el batch record de Glam.';
    return;
  end if;
  perform set_config('request.jwt.claims',
    json_build_object('usuario_id', v_dt::text, 'rol', 'DIRECCION_TECNICA',
                      'roles', json_build_array('DIRECCION_TECNICA'))::text, true);

  select id into v_glam from gmp.terceros where nombre = 'Glam' and activo;
  if v_glam is null then
    raise exception 'No está el cliente tercerizado Glam.';
  end if;
  select id into v_prep from gmp.productos where nombre = 'PREP 8ml. (NUEVO)' and tercero_id is null;

  for r in
    select * from (values
      (1, 'ACEITE DE CUTICULAS GLAM 8ml',              240, null::text,
          'Composición: misma fórmula que el aceite de cutículas de Nail Show.'),
      (2, 'pH PREPARADOR DE UÑAS NATURALES GLAM 8 ml', 232, null::text,
          'Composición: el PREP de Nail Show (alcohol isopropílico 70 %, acetato de butilo 30 %).'),
      (3, 'ABLANDADOR DE CUTICULAS GLAM 8ml',          408, 'pH: 11,6.',
          'Composición: CMC (% no informado), hidróxido de sodio 4,5 %, agua csp.')
    ) as t(n, nombre, unidades, ph, composicion)
  loop
    -- Producto y fórmula (borrador) ------------------------------------------
    v_prod := (gmp.alta_producto_tercero(v_glam, r.nombre, case when r.n = 2 then v_prep end, null)).id;

    insert into gmp.formulas_fabricacion (producto_id, version, estado, emitida_por)
    values (v_prod, '01', 'BORRADOR', v_dt) returning id into v_f;

    if r.n = 2 then
      insert into gmp.formula_componentes (formula_id, orden, insumo_id, nombre_libre, porcentaje_pp, es_csp)
      select v_f, c.orden, c.insumo_id, c.nombre_libre, c.porcentaje_pp, c.es_csp
        from gmp.formula_componentes c
        join gmp.formulas_fabricacion f on f.id = c.formula_id
       where f.producto_id = v_prep and f.estado = 'VIGENTE' and not c.anulado;
    end if;

    -- Orden del 10/11/2026 ------------------------------------------------------
    insert into gmp.ordenes_produccion (formula_id, producto_id, jornada, vencimiento, cantidad_teorica,
                                        unidad, unidades_previstas, presentacion_texto, observaciones)
    values (v_f, v_prod, date '2026-11-10', date '2029-11-10', r.unidades * 0.008, 'L', r.unidades, '8 ml',
            v_carga || v_granel || ' ' || r.composicion || ' Recuento: ' || r.unidades || ' unidades de 8 ml.')
    returning id into v_o;

    insert into gmp.op_etapas (orden_id, etapa, datos, observaciones) values
      (v_o, 'PESADA',          jsonb_build_object('no_aplica', true, 'motivo', 'No se pesó: ' || v_granel), v_carga),
      (v_o, 'ELABORACION',     jsonb_build_object('no_aplica', true, 'motivo', 'No se elaboró: ' || v_granel), v_carga),
      (v_o, 'MUESTREO_GRANEL', jsonb_build_object('no_aplica', true, 'motivo', 'Sin granel en este lote: ' || v_granel), v_carga),
      (v_o, 'CC_GRANEL',       jsonb_build_object('no_aplica', true, 'motivo', 'Sin granel en este lote: se controló el producto terminado.'), v_carga),
      (v_o, 'FRACCIONAMIENTO', jsonb_build_object('no_aplica', true, 'motivo', 'No se envasó: solo se etiquetaron las unidades ya envasadas.'),
                               v_carga || 'Etiquetado de ' || r.unidades || ' unidades de 8 ml con rótulo Glam.'),
      (v_o, 'MUESTREO_PT',     '{}'::jsonb,
                               v_carga || 'Muestras de 8 ml tomadas para el control; cantidad no registrada.'),
      (v_o, 'CC_PT',           jsonb_build_object('aprobado', true),
                               v_carga || 'Control visual: aspecto, color, olor, envase, cierre y rotulado conformes. '
                               || coalesce(r.ph, 'Sin mediciones instrumentales.')),
      (v_o, 'CONTRAMUESTRA',   jsonb_build_object('no_aplica', true, 'motivo', 'Sin contramuestra registrada en la carga posterior.'), v_carga),
      (v_o, 'REVISION',        jsonb_build_object('no_conformidades', 'Ninguna', 'rotulos_adjuntos', false),
                               v_carga || 'Batch record cargado después del hecho.');

    update gmp.op_etapas set controlo_por = v_dt where orden_id = v_o;
    perform gmp.terminar_orden(v_o, r.unidades * 0.008, r.unidades);
    perform gmp.liberar_orden(v_o, true, null);
  end loop;
end;
$$;
