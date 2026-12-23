-- ---------------------------------------------------------------------------
-- Propósito : Registrar a posteriori los cuatro lotes de Up My Hair (cliente
--             tercerizado) elaborados del 15 al 18/12/2026: shampoo, loción de
--             biotina, splash y acondicionador. Da de alta el cliente, los
--             productos, sus fórmulas y especificaciones (en borrador) y sus
--             procedimientos (pendientes de aprobación); corrige lo entregado
--             por el proveedor Débora, registra el mix de crecimiento que no
--             estaba cargado, descuenta una sola vez lo usado, abre, controla
--             y libera las cuatro órdenes, y da salida a lo devuelto.
-- Reglas    : §4.7 (orden y batch record), §3.4 (realizó y controló la misma
--             persona: queda marcado), RN-10, RN-50, RN-51, RN-54,
--             invariantes 1, 2, 6 y 8 (nada se edita: se agrega).
--             Pedido y autorización del codirector técnico, 2026-12-23,
--             incluido descontar insumos con el rol de Gerencia de Producción.
-- Fecha     : 2026-12-23
-- ---------------------------------------------------------------------------
--
-- CARGA POSTERIOR. Las marcas de tiempo las pone la base (now()). La fecha
-- real es la jornada de cada orden, y cada etapa dice «Transcripto a
-- posteriori».
--
-- QUÉ NO SE INVENTA. Quedan vacíos: horas, equipos, balanzas, cantidad y fecha
-- de muestras, contramuestras, granel obtenido, ácido láctico y colorante
-- usados, tapas y bombas, envase de la loción y etiqueta del splash. El aroma
-- lo trajo el proveedor y no tiene lote: va con nombre y sin stock.
--
-- DENSIDAD. Sin dato en el sistema se toma 1 (símil agua, criterio de
-- Dirección Técnica), solo para esta carga: no se escribe en el catálogo.
-- Glicerina, almendras y ricino usan la que ya tenían.
--
-- STOCK. El producto es del cliente: no entra al stock de Nail Show. Lo que
-- sobra del proveedor sale como ajuste DEVOLUCION_A_PROVEEDOR.
--
-- En una base reconstruida sin la cuenta del codirector o sin las recepciones no hace nada.

do $$
declare
  v_dt      uuid;
  v_nombre  text;
  v_cli     uuid;
  v_prov    uuid;
  v_rec     uuid;
  v_ins     uuid;
  v_mix     text;
  v_lote    gmp.lotes_insumo%rowtype;
  v_agua    gmp.lotes_insumo%rowtype;
  v_prod    gmp.productos%rowtype;
  v_f       uuid;
  v_e       uuid;
  v_o       gmp.ordenes_produccion%rowtype;
  v_c       uuid;
  v_dens    numeric;
  v_ficha   text;
  v_filas   jsonb;
  v_pasos   jsonb;
  v_result  jsonb;
  v_nota    text;
  v_n       integer;
  v_cuenta  numeric;
  v_recs    constant text[] := array['00041/2026','00050/2026','00054/2026','00068/2026','00069/2026','00075/2026','00077/2026'];
  v_todas   constant jsonb := '{"0":true,"1":true,"2":true,"3":true,"4":true,"5":true}';
  v_rotulo  constant text := 'Rotulado propio. Proveedor sin rotular';
  v_dt_gp   text;
  v_solo_gp text;
  r         jsonb;
  m         jsonb;
  p         record;
  c         record;
begin
  select id, nombre_completo into v_dt, v_nombre from core.usuarios
   where email = 'salta.agustin@gmail.com' and rol = 'DIRECCION_TECNICA' and activo;
  if v_dt is null then
    raise notice 'Sin la cuenta del codirector técnico: no se cargan los lotes de Up My Hair.';
    return;
  end if;
  if exists (select 1 from gmp.terceros where nombre = 'Up My Hair') then
    raise exception 'Up My Hair ya está cargado: esta carga se hace una sola vez.';
  end if;
  v_dt_gp := json_build_object('usuario_id', v_dt::text, 'rol', 'DIRECCION_TECNICA',
               'roles', json_build_array('DIRECCION_TECNICA', 'GERENCIA_PRODUCCION'))::text;
  -- Sin Dirección Técnica: así el procedimiento nace pendiente de aprobación.
  v_solo_gp := json_build_object('usuario_id', v_dt::text, 'rol', 'GERENCIA_PRODUCCION',
               'roles', json_build_array('GERENCIA_PRODUCCION'))::text;
  perform set_config('request.jwt.claims', v_dt_gp, true);

  select count(*) into v_n from gmp.recepciones where numero = any (v_recs);
  if v_n = 0 then
    raise notice 'Base sin las recepciones del proveedor Débora: no se cargan los lotes de Up My Hair.';
    return;
  elsif v_n <> array_length(v_recs, 1) then
    raise exception 'Falta alguna de las recepciones del proveedor Débora.';
  end if;
  select proveedor_id into v_prov from gmp.recepciones where numero = '00054/2026';

  -- 1. Lo que entregó el proveedor -------------------------------------------
  for c in
    select * from (values
      ('RI-00113/2026', 2000, 'cetoestearílico 2 kg'),
      ('RI-00084/2026',  750, 'nanoesferas de biotina 750 ml'),
      ('RI-00078/2026',  400, 'extracto de romero 500 ml en total: 400 de este lote y 100 del RI-00141/2026'),
      ('RI-00112/2026',  500, 'AM177 500 ml')
    ) as t(ri, cantidad, detalle)
  loop
    select * into strict v_lote from gmp.lotes_insumo where numero_registro_interno = c.ri;
    insert into comercial.correcciones_lote (lote_insumo_id, bultos_despues, unidades_despues, motivo)
    values (v_lote.id, v_lote.cantidad_bultos, c.cantidad,
            'Cantidad entregada por el proveedor según Dirección Técnica (23/12/2026): ' || c.detalle || '.');
  end loop;

  -- 2. Mix de crecimiento: insumo, recepción y circuito de calidad ------------
  insert into gmp.insumos_catalogo (codigo_interno, nombre, tipo, unidad_medida, requiere_protocolo)
  values ('DB MIX CRECIMIENTO', 'DB MIX CRECIMIENTO', 'MATERIA_PRIMA', 'ml', false) returning id into v_ins;
  insert into gmp.recepciones (proveedor_id, numero_remito, coincide_con_pedido, observaciones)
  values (v_prov, 'Sin remito', true,
          'Transcripto a posteriori. Se usó en el lote de shampoo del 15/12/2026: la fecha real de entrega no está registrada. '
          || v_rotulo || '.')
  returning id into v_rec;
  insert into gmp.lotes_insumo (recepcion_id, insumo_id, cantidad_bultos, cantidad_unidades, unidad, contenedores_limpiados)
  values (v_rec, v_ins, 1, 250, 'ml', true) returning * into v_lote;
  v_mix := v_lote.numero_registro_interno;
  perform gmp.emitir_rotulo_lote_insumo(v_lote.id, 'CUARENTENA');
  perform gmp.registrar_muestreo(v_lote.id, 1, 'tubo de ensayo', 'Control de calidad', true, true, true, 1,
            'CONTRAMUESTRA', p_circunstancia_inusual =>
            'Transcripto a posteriori. ' || v_rotulo || '. Cantidad de muestra no registrada: se consigna la de I.50.4.');
  perform gmp.emitir_rotulo_lote_insumo(v_lote.id, 'EN_ANALISIS');
  perform gmp.dictaminar_lote_insumo(v_lote.id, 'Un tubo de ensayo',
            'Transcripto a posteriori. ' || v_rotulo || '. Lote y protocolo del proveedor: no registrados. Muestreo hecho en Control de Calidad.',
            'Cumple, según Dirección Técnica.', true);

  -- 3. A stock lo que faltaba -------------------------------------------------
  for c in
    select id from gmp.recepciones
     where (numero = any (v_recs) or id = v_rec) and not cargado_a_stock order by numero
  loop
    perform comercial.cargar_recepcion_a_stock(c.id);
  end loop;

  -- 4. Cliente y lotes --------------------------------------------------------
  insert into gmp.terceros (nombre, color, observaciones, creado_por)
  values ('Up My Hair', 'grape', 'Materias primas, envases y etiquetas provistos por el proveedor Débora.', v_dt)
  returning id into v_cli;
  select * into strict v_agua from gmp.lotes_insumo where numero_registro_interno = 'RI-00162/2026';

  -- mp: [nombre, lote interno (null = sin lote), kg]. El agua es c.s.p.
  -- acond: [lote interno de referencia del insumo, unidades].
  for r in select * from jsonb_array_elements(jsonb_build_array(
    jsonb_build_object(
      'nombre', 'SHAMPOO UP MY HAIR 250 ml', 'jornada', '2026-12-15', 'vence', '2028-12-15',
      'tamano', 26, 'unidad', 'kg', 'presentacion', '250 ml',
      'mp', jsonb_build_array(
        jsonb_build_array('Agua desionizada', 'RI-00162/2026', 19.49),
        jsonb_build_array('Glicerina', 'RI-00085/2026', 0.520),
        jsonb_build_array('Goma xántica', 'RI-00133/2026', 0.208),
        jsonb_build_array('Biotina (nanoesferas)', 'RI-00084/2026', 0.173),
        jsonb_build_array('Mix crecimiento', v_mix, 0.173),
        jsonb_build_array('Resveratrol', 'RI-00135/2026', 0.026),
        jsonb_build_array('Betaína', 'RI-00146/2026', 5.2),
        jsonb_build_array('Aroma (provisto por Débora)', null, 0.078),
        jsonb_build_array('DMD (DMDM hidantoína)', 'RI-00087/2026', 0.130)),
      'nota_pesada', 'Medido en volumen: agua 19,49 L, biotina 173 ml, mix crecimiento 173 ml, resveratrol 26 ml y betaína 5,2 L; se expresa en kg con densidad 1.',
      'pasos', jsonb_build_array(
        'Mezclar la goma xántica con la glicerina (proceso en frío).',
        'Volcar en el agua, agitando 20 a 30 min.',
        'Agregar biotina, mix crecimiento y resveratrol.',
        'Incorporar la betaína despacio, sin batir.',
        'Premezclar y agregar el aroma.',
        'Agregar DMD.',
        'Medir pH y ajustar con ácido láctico.',
        'Agregar colorante a gotas.',
        'Dejar en reposo.',
        'Verificar y envasar.'),
      'nota_elab', 'Quedaron pequeños grumos de goma al terminar. Resolución: no registrada.',
      'espec', jsonb_build_array(
        jsonb_build_array('Aspecto', 'ORGANOLEPTICO', 'VALOR_TEXTO', 'Gel homogéneo, sin grumos', null, null,
                          'Quedaron pequeños grumos de goma al terminar', null),
        jsonb_build_array('pH', 'FISICOQUIMICO', 'RANGO', null, 4.5, 5.5, 5.5, true)),
      'no_conf', 'Pequeños grumos de goma al terminar la elaboración; resolución no registrada.',
      'acond', jsonb_build_array(jsonb_build_array('RI-00096/2026', 100), jsonb_build_array('RI-00122/2026', 100)),
      'nota_env', '100 envases negros de 250 ml y 100 etiquetas de shampoo. Tapas: no registradas.'),
    jsonb_build_object(
      'nombre', 'LOCIÓN DE BIOTINA UP MY HAIR 150 ml', 'jornada', '2026-12-16', 'vence', '2028-12-16',
      'tamano', 15.5, 'unidad', 'L', 'presentacion', '150 ml',
      'mp', jsonb_build_array(
        jsonb_build_array('Agua desionizada', 'RI-00162/2026', 14.865),
        jsonb_build_array('Biotina (nanoesferas)', 'RI-00084/2026', 0.310, 2.00),
        jsonb_build_array('Extracto de romero', 'RI-00078/2026', 0.031, 0.20),
        jsonb_build_array('Extracto de ortiga', 'RI-00076/2026', 0.031, 0.20),
        jsonb_build_array('Extracto de cola de caballo', 'RI-00079/2026', 0.0155, 0.10),
        jsonb_build_array('Extracto de yerba mate', 'RI-00081/2026', 0.0155, 0.10),
        jsonb_build_array('Extracto de jengibre', 'RI-00082/2026', 0.0155, 0.10),
        jsonb_build_array('Extracto de laurel', 'RI-00080/2026', 0.0155, 0.10),
        jsonb_build_array('Capilmax', 'RI-00134/2026', 0.0775, 0.50),
        jsonb_build_array('DMD (DMDM hidantoína)', 'RI-00087/2026', 0.0775, 0.50),
        jsonb_build_array('Perfume (provisto por Débora)', null, 0.0465, 0.30)),
      'pasos', jsonb_build_array(
        'Cargar la mayor parte del agua.',
        'Incorporar biotina, extractos y Capilmax.',
        'Agregar DMD y perfume.',
        'Completar con agua.',
        'Agregar colorante a gotas.',
        'Medir pH, sin ajustar.',
        'Verificar y envasar.'),
      'espec', jsonb_build_array(
        jsonb_build_array('pH', 'FISICOQUIMICO', 'VALOR_TEXTO', 'Propio de la fórmula (no se ajusta)', null, null, 5.5, true),
        jsonb_build_array('Color', 'ORGANOLEPTICO', 'VALOR_TEXTO', 'Rosa muy tenue', null, null, null, true)),
      'acond', jsonb_build_array(jsonb_build_array('RI-00121/2026', 100)),
      'nota_env', '100 etiquetas de biotina. Envase y tapa o bomba: no registrados.'),
    jsonb_build_object(
      'nombre', 'SPLASH UP MY HAIR 250 ml', 'jornada', '2026-12-17', 'vence', '2028-12-17',
      'tamano', 26, 'unidad', 'kg', 'presentacion', '250 ml',
      'mp', jsonb_build_array(
        jsonb_build_array('Agua desionizada', 'RI-00162/2026', 24.570),
        jsonb_build_array('Alcohol cetoestearílico', 'RI-00113/2026', 0.520),
        jsonb_build_array('Amonio 50 %', 'RI-00086/2026', 0.260),
        jsonb_build_array('Extracto de romero', 'RI-00078/2026', 0.130),
        jsonb_build_array('Aceite de almendras', 'RI-00075/2026', 0.026),
        jsonb_build_array('Aceite de ricino', 'RI-00111/2026', 0.026),
        jsonb_build_array('Nanoesferas de biotina', 'RI-00084/2026', 0.130),
        jsonb_build_array('AM177', 'RI-00112/2026', 0.130),
        jsonb_build_array('Aroma (provisto por Débora)', null, 0.078),
        jsonb_build_array('DMD (DMDM hidantoína)', 'RI-00087/2026', 0.130)),
      'pasos', jsonb_build_array(
        'Llevar el agua a 70-75 °C.',
        'Disolver el alcohol cetoestearílico.',
        'Agregar el amonio.',
        'Emulsionar y agitar hasta 40 °C.',
        'Incorporar de a uno el resto de los componentes.',
        'Ajustar pH con ácido láctico.',
        'Agregar colorante a gotas.',
        'Verificar y envasar.'),
      'espec', jsonb_build_array(
        jsonb_build_array('pH', 'FISICOQUIMICO', 'RANGO', null, 5.0, 6.0, 5.5, true),
        jsonb_build_array('Color', 'ORGANOLEPTICO', 'VALOR_TEXTO', 'Rosa bebé muy suave', null, null, null, true)),
      'acond', jsonb_build_array(jsonb_build_array('RI-00096/2026', 100)),
      'nota_env', '100 envases negros de 250 ml. Etiqueta y tapa o bomba: no registradas.'),
    jsonb_build_object(
      'nombre', 'ACONDICIONADOR UP MY HAIR 250 ml', 'jornada', '2026-12-18', 'vence', '2028-12-18',
      'tamano', 26, 'unidad', 'kg', 'presentacion', '250 ml',
      'mp', jsonb_build_array(
        jsonb_build_array('Agua desionizada', 'RI-00162/2026', 23.010),
        jsonb_build_array('Alcohol cetoestearílico', 'RI-00113/2026', 1.300),
        jsonb_build_array('Amonio 50 %', 'RI-00086/2026', 0.650),
        jsonb_build_array('Glicerina', 'RI-00085/2026', 0.260),
        jsonb_build_array('Extracto de romero', 'RI-00078/2026', 0.130),
        jsonb_build_array('Aceite de almendras', 'RI-00075/2026', 0.026),
        jsonb_build_array('Aceite de ricino', 'RI-00111/2026', 0.026),
        jsonb_build_array('Nanoesferas de biotina', 'RI-00084/2026', 0.130),
        jsonb_build_array('Nanoesferas capilares', 'RI-00083/2026', 0.130),
        jsonb_build_array('AM177', 'RI-00112/2026', 0.130),
        jsonb_build_array('Aroma (provisto por Débora)', null, 0.078),
        jsonb_build_array('DMD (DMDM hidantoína)', 'RI-00087/2026', 0.130)),
      'pasos', jsonb_build_array(
        'Llevar el agua a 70-75 °C.',
        'Disolver el alcohol cetoestearílico.',
        'Agregar el amonio y emulsionar sin grumos.',
        'Enfriar a 40 °C o menos.',
        'Incorporar de a uno el resto de los componentes.',
        'Agregar colorante a gotas.',
        'Comparar con la muestra.',
        'Envasar.'),
      'espec', jsonb_build_array(
        jsonb_build_array('Aspecto', 'ORGANOLEPTICO', 'VALOR_TEXTO', 'Crema homogénea', null, null, null, true),
        jsonb_build_array('Color', 'ORGANOLEPTICO', 'VALOR_TEXTO', 'Rosa bebé', null, null, null, true),
        jsonb_build_array('Comparación con la muestra', 'ORGANOLEPTICO', 'CONTRA_PATRON', 'Igual a la muestra', null, null, null, true)),
      'acond', jsonb_build_array(jsonb_build_array('RI-00117/2026', 100), jsonb_build_array('RI-00123/2026', 100)),
      'nota_env', '100 envases negros de 250 ml y 100 etiquetas de acondicionador. Tapas: no registradas.')
  )) loop
    v_nota := format('Transcripto a posteriori. Elaborado el %s, cargado el 23/12/2026. ',
                     to_char((r ->> 'jornada')::date, 'DD/MM/YYYY'));

    -- Producto, especificación, fórmula y procedimiento
    v_prod := gmp.alta_producto_tercero(v_cli, r ->> 'nombre');
    insert into gmp.especificaciones (codigo_poe, version, producto_id, tipo_producto, denominacion, vida_util_meses, emitida_por)
    values (v_prod.codigo_interno, '00', v_prod.id, 'TERMINADO', r ->> 'nombre', 24, v_dt) returning id into v_e;
    v_result := '{}';
    v_n := 0;
    for m in select * from jsonb_array_elements(r -> 'espec') loop
      v_n := v_n + 1;
      insert into gmp.espec_parametros (especificacion_id, orden, nombre, grupo, tipo_criterio, valor_texto, valor_min, valor_max)
      values (v_e, v_n, m ->> 0, (m ->> 1)::gmp.grupo_parametro_enum, (m ->> 2)::gmp.tipo_criterio_enum,
              m ->> 3, (m ->> 4)::numeric, (m ->> 5)::numeric)
      returning id into v_c;
      v_result := v_result || jsonb_build_object(v_c::text,
                    jsonb_strip_nulls(jsonb_build_object('valor', m -> 6, 'cumple', m -> 7)));
    end loop;

    insert into gmp.formulas_fabricacion (producto_id, version, estado, emitida_por, especificacion_id)
    values (v_prod.id, '01', 'BORRADOR', v_dt, v_e) returning id into v_f;
    v_filas := '[]';
    v_n := 0;
    for m in select * from jsonb_array_elements(r -> 'mp') loop
      v_n := v_n + 1;
      v_lote := null;
      if m ->> 1 is not null then
        select * into strict v_lote from gmp.lotes_insumo where numero_registro_interno = m ->> 1;
      end if;
      insert into gmp.formula_componentes (formula_id, orden, insumo_id, nombre_libre, porcentaje_pp, es_csp, observacion)
      values (v_f, v_n, v_lote.insumo_id, case when v_lote.id is null then m ->> 0 end,
              case when v_n > 1 then coalesce((m ->> 3)::numeric, round((m ->> 2)::numeric * 100 / (r ->> 'tamano')::numeric, 4)) end,
              v_n = 1,
              case when v_n > 1 and m ->> 3 is null then 'Porcentaje calculado de la pesada del lote.' end);
      v_filas := v_filas || jsonb_build_array(jsonb_strip_nulls(jsonb_build_object(
        'componente', m ->> 0, 'cantidad', m -> 2, 'realizo', v_nombre,
        'lote', case when v_lote.id is null then 'Sin lote registrado. ' || v_rotulo
                     when v_n = 1 then v_lote.numero_registro_interno
                     else v_lote.numero_registro_interno
                          || case when v_lote.lote_proveedor is null then ' · lote de proveedor no registrado'
                                  else ' · prov. ' || v_lote.lote_proveedor end
                          || ' · ' || v_rotulo end)));
    end loop;

    perform set_config('request.jwt.claims', v_solo_gp, true);
    insert into gmp.formula_procedimientos (formula_id, version, texto, redactado_por)
    select v_f, 1, string_agg(t.n || '. ' || t.paso, E'\n' order by t.n), v_dt
      from jsonb_array_elements_text(r -> 'pasos') with ordinality as t(paso, n);
    perform set_config('request.jwt.claims', v_dt_gp, true);

    -- Orden: el lote de agua queda asociado para que salga de ese bidón
    insert into gmp.ordenes_produccion (formula_id, producto_id, jornada, vencimiento, cantidad_teorica, unidad,
                                        unidades_previstas, presentacion_texto, lote_insumo_id, observaciones)
    values (v_f, v_prod.id, (r ->> 'jornada')::date, (r ->> 'vence')::date, (r ->> 'tamano')::numeric, r ->> 'unidad',
            100, r ->> 'presentacion', v_agua.id,
            v_nota || 'Materias primas del proveedor Débora: ' || v_rotulo || '. '
            || 'Ácido láctico y colorante: cantidad no registrada. Procedimiento pendiente de aprobación por Dirección Técnica.')
    returning * into v_o;

    -- Consumo: lo pesado, una sola vez, en la unidad de la ficha
    for m in
      select x from jsonb_array_elements(r -> 'mp') x where x ->> 1 is not null
      union all
      select jsonb_build_array('', a ->> 0, a -> 1, 'u') from jsonb_array_elements(r -> 'acond') a
    loop
      select l.* into strict v_lote from gmp.lotes_insumo l where l.numero_registro_interno = m ->> 1;
      select unidad_medida into v_ficha from gmp.insumos_catalogo where id = v_lote.insumo_id;
      v_dens := case when v_lote.id = v_agua.id then 1 else coalesce(comercial.densidad_insumo(v_lote.insumo_id), 1) end;
      insert into comercial.orden_consumos (orden_id, insumo_id, unidad, cantidad)
      values (v_o.id, v_lote.insumo_id, v_ficha,
              case when m ->> 3 = 'u' then (m ->> 2)::numeric
                   else round(comercial.convertir_cantidad((m ->> 2)::numeric, 'kg', v_ficha, v_dens), 4) end)
      returning id into v_c;
      perform comercial.descontar_insumo_orden(v_c, format('Orden %s, lote %s. Transcripto a posteriori', v_o.numero, v_o.numero_lote));
      -- La materia prima tiene que haber salido del lote que dice la pesada.
      if m ->> 3 is distinct from 'u' and exists (
        select 1 from comercial.movimientos_stock where documento_id = v_c and lote_insumo_id <> v_lote.id) then
        raise exception 'El consumo de % salió de otro lote.', m ->> 0;
      end if;
    end loop;

    -- Etapas
    select jsonb_agg(jsonb_build_object('operario', v_nombre, 'paso', t.paso) order by t.n) into v_pasos
      from jsonb_array_elements_text(r -> 'pasos') with ordinality as t(paso, n);
    insert into gmp.registros_analisis (orden_id, registro, numero, tamano_muestra, descripcion, conclusiones, aprobado)
    values (v_o.id, 'R.50.10.1', '', 'No registrado',
            v_nota || 'Muestreo hecho en Control de Calidad. pH medido: 5,5.'
            || coalesce(' ' || (r ->> 'nota_elab'), ''), 'Aprobado, según Dirección Técnica.', true)
    returning id into v_c;

    insert into gmp.op_etapas (orden_id, etapa, datos, observaciones) values
      (v_o.id, 'PESADA', jsonb_build_object('verificaciones', v_todas - '5', 'pesadas', v_filas),
         v_nota || coalesce((r ->> 'nota_pesada') || ' ', '') || 'Balanzas: no registradas.'),
      (v_o.id, 'ELABORACION', jsonb_build_object('verificaciones', v_todas - '4' - '5', 'proceso', v_pasos),
         v_nota || coalesce((r ->> 'nota_elab') || ' ', '')
         || 'Horas, equipos y cantidad de colorante' || case when r ->> 'nombre' ~ 'SHAMPOO|SPLASH' then ' y ácido láctico' else '' end
         || ': no registrados.'),
      (v_o.id, 'MUESTREO_GRANEL', '{}', v_nota || 'Muestreo hecho en Control de Calidad. Cantidad, fecha y hora: no registradas.'),
      (v_o.id, 'CC_GRANEL', jsonb_build_object('aprobado', true, 'registro_analisis_id', v_c), v_nota || 'pH medido: 5,5.'),
      (v_o.id, 'FRACCIONAMIENTO', jsonb_build_object('verificaciones', v_todas, 'proceso', jsonb_build_array(jsonb_build_object('operario', v_nombre))),
         v_nota || '100 unidades de ' || (r ->> 'presentacion') || '. ' || (r ->> 'nota_env') || ' Horas y balanza: no registradas.'),
      (v_o.id, 'MUESTREO_PT', '{"muestras": []}', v_nota || 'Muestreo hecho en Control de Calidad. Muestras: no registradas.'),
      (v_o.id, 'CC_PT', jsonb_build_object('aprobado', true, 'resultados', v_result),
         v_nota || 'pH medido: 5,5. Especificación en borrador, pendiente de aprobación.'),
      (v_o.id, 'CONTRAMUESTRA', '{}', v_nota || 'Contramuestra: sin datos registrados.'),
      (v_o.id, 'REVISION', jsonb_strip_nulls(jsonb_build_object('no_conformidades', r -> 'no_conf')),
         v_nota || 'Rótulos y etiquetas adjuntos: no registrado.');
    update gmp.op_etapas set controlo_por = v_dt where orden_id = v_o.id;

    -- Granel obtenido: no registrado
    perform gmp.terminar_orden(v_o.id, null, 100);
    perform gmp.liberar_orden(v_o.id, true, null);
  end loop;

  -- 5. Devolución al proveedor de todo lo que queda ---------------------------
  for p in
    select s.articulo_id, s.lote_insumo_id, s.deposito_id, s.saldo
      from comercial.v_saldos_stock s
      join gmp.lotes_insumo l on l.id = s.lote_insumo_id
      join gmp.recepciones rc on rc.id = l.recepcion_id
     where (rc.numero = any (v_recs) or rc.id = v_rec) and s.saldo > 0
     order by l.numero_registro_interno
  loop
    insert into comercial.movimientos_stock (articulo_id, lote_insumo_id, deposito_id, tipo, cantidad, motivo, motivo_tipo)
    values (p.articulo_id, p.lote_insumo_id, p.deposito_id, 'SALIDA_AJUSTE', -p.saldo,
            'Devuelto a Débora (saldo del sistema)', 'DEVOLUCION_A_PROVEEDOR');
  end loop;

  -- 6. Control de la carga ----------------------------------------------------
  select count(*) into v_n from gmp.ordenes_produccion o join gmp.productos pr on pr.id = o.producto_id
   where pr.tercero_id = v_cli and o.estado = 'LIBERADA';
  if v_n <> 4 then
    raise exception 'Se esperaban 4 lotes liberados y hay %.', v_n;
  end if;
  select -sum(ms.cantidad) into v_cuenta from comercial.movimientos_stock ms
    join comercial.orden_consumos oc on oc.id = ms.documento_id and ms.documento_tipo = 'ORDEN_CONSUMO'
    join gmp.ordenes_produccion o on o.id = oc.orden_id
    join gmp.productos pr on pr.id = o.producto_id
   where pr.tercero_id = v_cli and ms.lote_insumo_id = v_agua.id;
  if v_cuenta is distinct from 81.935 then
    raise exception 'El agua descontada da % y se pesaron 81,935 L.', v_cuenta;
  end if;
end;
$$;
