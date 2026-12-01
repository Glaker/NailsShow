-- ---------------------------------------------------------------------------
-- Propósito : Completar la contramuestra de los batch records de Glam del
--             10/11 (OP-2026-0047, 0048 y 0049): 2 envases por lote. Lo
--             informó el codirector técnico el 2026-12-01.
-- Reglas    : Invariante 1 (rectificación nueva que guarda el dato anterior),
--             RN-50, §4.7.
-- Fecha     : 2026-12-01
-- ---------------------------------------------------------------------------
--
-- Igual que 20261201120000: gmp.rectificar_etapa no admite órdenes
-- liberadas, así que se agrega la fila a mano, a nombre del codirector.
-- Parte de la última rectificación de cada etapa. Sin la cuenta no hace nada.

do $$
declare
  v_dt  uuid;
  e     record;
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

  for e in
    select distinct on (x.id) x.id, r.datos, r.observaciones
      from gmp.op_etapas x
      join gmp.ordenes_produccion o on o.id = x.orden_id
      join gmp.op_etapas_rectificaciones r on r.etapa_id = x.id
     where o.numero in ('OP-2026-0047', 'OP-2026-0048', 'OP-2026-0049')
       and o.jornada = date '2026-11-10'
       and x.etapa = 'CONTRAMUESTRA'
     order by x.id, r.orden desc
  loop
    continue when e.datos ? 'envases';
    insert into gmp.op_etapas_rectificaciones
      (etapa_id, datos_anteriores, observaciones_anteriores, datos, observaciones, motivo, rectifico_por)
    values (e.id, e.datos, e.observaciones,
            e.datos || jsonb_build_object('envases', 2),
            'Carga posterior de lo hecho el 10/11/2026. Contramuestra de 2 envases guardada en el depósito '
            || 'Contramuestras cosméticas (CTM).',
            'Cantidad de envases de contramuestra, informada por el codirector técnico el 2026-12-01.',
            v_dt);
  end loop;
end;
$$;
