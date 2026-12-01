-- ---------------------------------------------------------------------------
-- Propósito : Sacar la marca «se pesa en la recepción» (RN-03) a los insumos
--             «Db …» dados de alta el 2026-12-01. Se tildó por error (se la
--             leyó como «se mide por peso»): ninguno es pigmento, hay
--             extractos, aceites, una pipeta y un envase. La recepción les
--             pedía «Peso del pigmento (kg)» y no dejaba registrarla. Lo
--             pidió el codirector técnico el 2026-12-01.
-- Reglas    : RN-03 (pesada de pigmentos, que no corresponde a estos
--             insumos), §3.3 / D-catalogo-1, RN-50.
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
   where requiere_pesada_recepcion
     and codigo_interno ilike 'Db %'
     and (creado_en at time zone 'America/Argentina/Buenos_Aires')::date = date '2026-12-01';
end;
$$;
