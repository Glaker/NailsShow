-- ---------------------------------------------------------------------------
-- Propósito : Sacarle a «Db aceite de ricino» la marca «se pesa en la
--             recepción» (RN-03), que quedó tildada por error al darlo de
--             alta. Es un aceite medido en ml, no un pigmento: la recepción
--             le pedía «Peso del pigmento (kg)» y no dejaba registrarla.
--             Lo pidió el codirector técnico el 2026-12-01.
-- Reglas    : RN-03 (pesada de pigmentos, que no corresponde a este
--             insumo), §3.3 / D-catalogo-1 (edición de la ficha), RN-50.
-- Fecha     : 2026-12-01
-- ---------------------------------------------------------------------------

do $$
declare
  v_dt uuid;
begin
  select id into v_dt from core.usuarios
   where email = 'salta.agustin@gmail.com' and rol = 'DIRECCION_TECNICA' and activo;
  if v_dt is not null then
    perform set_config('request.jwt.claims',
      json_build_object('usuario_id', v_dt::text, 'rol', 'DIRECCION_TECNICA',
                        'roles', json_build_array('DIRECCION_TECNICA'))::text, true);
  end if;

  update gmp.insumos_catalogo
     set requiere_pesada_recepcion = false
   where id = 'dbfbbd79-c6f2-4197-8b13-e758e0a56a8c'
     and requiere_pesada_recepcion;
end;
$$;
