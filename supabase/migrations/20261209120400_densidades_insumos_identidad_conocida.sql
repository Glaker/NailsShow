-- ---------------------------------------------------------------------------
-- Propósito : Vincular con su densidad de bibliografía (20 °C, ya cargada en
--             gmp.densidades_referencia, fuente LITERATURA) los tres insumos
--             «Db …» de identidad química conocida que siguen sin densidad:
--               Db aceite almendras -> Aceite de almendras dulces
--               DB aceite de ricino -> Aceite de ricino
--               Db glicerina        -> Glicerina
--             Sin densidad, una fórmula en g no se puede convertir a ml (ni al
--             revés) con estos insumos, que están en ml. No se inventa ningún
--             compuesto nuevo ni se toca ninguna densidad cargada a mano.
-- Reglas    : PG.60.8 (fórmula maestra en %P/P), I.50.25 (densidad);
--             RN-50 (el cambio queda en core.auditoria). Pedido del usuario:
--             «cargá densidades de todos los productos que puedas».
-- Fecha     : 2026-12-08
-- ---------------------------------------------------------------------------
--
-- Guardas: solo toca insumos activos con densidad_referencia_id NULL (no pisa
-- nada cargado a mano) y se identifican por id, porque el código de uno de
-- ellos tiene un espacio al final ('Db glicerina '). Si alguno de los tres
-- compuestos de referencia falta o está inactivo, aborta.
-- Quedan afuera, a propósito: aceite de coco (sólido bajo ~24 °C: la densidad
-- depende de la temperatura de uso), vitamina E (¿tocoferol o acetato?),
-- ácido láctico (la concentración no figura) y todo producto propietario.

do $$
declare
  v_dt uuid;
  v_n  integer;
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

  if (select count(*) from gmp.densidades_referencia d
       where d.activo and d.nombre in ('Aceite de almendras dulces', 'Aceite de ricino', 'Glicerina')) <> 3 then
    raise exception 'Falta alguna densidad de referencia (almendras dulces, ricino o glicerina) o está inactiva.';
  end if;

  update gmp.insumos_catalogo i
     set densidad_referencia_id = d.id
    from (values
            ('3c5f25ce-8d49-4227-b2be-9af28a13752d'::uuid, 'Aceite de almendras dulces'),  -- Db aceite almendras
            ('dbfbbd79-c6f2-4197-8b13-e758e0a56a8c'::uuid, 'Aceite de ricino'),            -- DB aceite de ricino
            ('204532dc-e3ae-4d78-a749-dc9b1eb06951'::uuid, 'Glicerina')                    -- Db glicerina
         ) as v(insumo_id, compuesto)
    join gmp.densidades_referencia d on d.nombre = v.compuesto and d.activo
   where i.id = v.insumo_id
     and i.activo
     and i.densidad_referencia_id is null;
  get diagnostics v_n = row_count;
  raise notice 'Insumos vinculados a su densidad de bibliografía: % de 3 (los que ya tenían densidad no se tocan).', v_n;
end;
$$;
