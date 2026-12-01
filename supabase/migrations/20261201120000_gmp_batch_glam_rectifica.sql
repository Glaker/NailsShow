-- ---------------------------------------------------------------------------
-- Propósito : Rectificar tres etapas de los batch records de Glam del 10/11
--             (OP-2026-0047, 0048 y 0049, cargados el 2026-11-30 por
--             20261130140000): muestreo de PT (sí se tomaron muestras de
--             5 ml), contramuestra (sí, en el depósito de contramuestras) y
--             revisión (rótulos adjuntos). Lo informó el codirector técnico
--             el 2026-12-01.
-- Reglas    : Invariante 1 (la etapa controlada no se toca: la corrección es
--             una fila nueva en gmp.op_etapas_rectificaciones que guarda el
--             dato anterior), RN-50 (auditoría), §4.7.
-- Fecha     : 2026-12-01
-- ---------------------------------------------------------------------------
--
-- POR QUÉ NO POR gmp.rectificar_etapa. Esa función no rectifica órdenes ya
-- liberadas. Estas se liberaron en la misma carga posterior, un día antes, y
-- la corrección es de esa carga: lo decidió el codirector técnico, que firmó
-- todo. Se hace lo mismo que la función (fila nueva con el dato anterior y
-- el motivo), a su nombre, sin cambiar estado ni etapas.
--
-- En una base reconstruida sin la cuenta del codirector no hace nada.

do $$
declare
  v_dt     uuid;
  v_nombre text;
  v_motivo constant text :=
    'Corrección de la carga posterior del 2026-11-30, informada por el codirector técnico el 2026-12-01.';
  e        record;
  v_datos  jsonb;
  v_obs    text;
begin
  select id into v_dt from core.usuarios
   where email = 'salta.agustin@gmail.com' and rol = 'DIRECCION_TECNICA' and activo;
  if v_dt is null then
    raise notice 'Sin la cuenta del codirector técnico: no se rectifica.';
    return;
  end if;
  perform set_config('request.jwt.claims',
    json_build_object('usuario_id', v_dt::text, 'rol', 'DIRECCION_TECNICA',
                      'roles', json_build_array('DIRECCION_TECNICA'))::text, true);
  select nombre_completo into v_nombre from core.v_nomina where id = v_dt;

  for e in
    select x.*
      from gmp.op_etapas x
      join gmp.ordenes_produccion o on o.id = x.orden_id
      join gmp.productos p on p.id = o.producto_id
      join gmp.terceros t on t.id = p.tercero_id
     where t.nombre = 'Glam' and o.jornada = date '2026-11-10'
       and o.numero in ('OP-2026-0047', 'OP-2026-0048', 'OP-2026-0049')
       and x.etapa in ('MUESTREO_PT', 'CONTRAMUESTRA', 'REVISION')
       and not exists (select 1 from gmp.op_etapas_rectificaciones r where r.etapa_id = x.id)
  loop
    if e.etapa = 'MUESTREO_PT' then
      v_datos := jsonb_build_object('muestras', jsonb_build_array(jsonb_build_object(
                   'tamano', '5 ml', 'n_muestra', 1, 'fecha', '2026-11-10')));
      v_obs := 'Carga posterior de lo hecho el 10/11/2026. Muestra de 5 ml para el control.';
    elsif e.etapa = 'CONTRAMUESTRA' then
      v_datos := jsonb_build_object('operario', v_nombre, 'fecha', '2026-11-10');
      v_obs := 'Carga posterior de lo hecho el 10/11/2026. Contramuestra guardada en el depósito '
               || 'Contramuestras cosméticas (CTM); cantidad de envases no registrada.';
    else
      v_datos := e.datos || jsonb_build_object('rotulos_adjuntos', true);
      v_obs := e.observaciones;
    end if;

    insert into gmp.op_etapas_rectificaciones
      (etapa_id, datos_anteriores, observaciones_anteriores, datos, observaciones, motivo, rectifico_por)
    values (e.id, e.datos, e.observaciones, v_datos, v_obs, v_motivo, v_dt);
  end loop;
end;
$$;
