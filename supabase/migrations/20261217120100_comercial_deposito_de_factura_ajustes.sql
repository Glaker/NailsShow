-- ---------------------------------------------------------------------------
-- Propósito : Ajustes de revisión a 20261217120000 (la factura decide el
--             depósito):
--             · deposito_de_factura solo la llaman cargar_factura_x y
--               cargar_factura_venta (SECURITY DEFINER): sin EXECUTE para
--               public, anon ni authenticated (CLAUDE.md §5).
--             · Un depósito desactivado no recibe descuentos: igual que antes
--               con Berna («numero = 'BER' and activo»).
--             · El número se valida antes del cast: un texto no numérico da
--               el mensaje propio y no «invalid input syntax».
--             · La política cita la decisión.
-- Reglas    : D-factura-decide-deposito-1, D-factura-x-1.
-- Fecha     : 2026-12-17
-- ---------------------------------------------------------------------------

create or replace function comercial.deposito_de_factura(p_factura jsonb, p_defecto uuid)
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v_txt text := nullif(btrim(p_factura ->> 'deposito_holistor'), '');
  v_dep uuid;
begin
  if v_txt is null then
    return p_defecto;
  end if;
  if v_txt ~ '^\d{1,6}$' then
    select h.deposito_id into v_dep
      from comercial.depositos_holistor h
      join gmp.depositos d on d.id = h.deposito_id and d.activo
     where h.numero = v_txt::integer;
  end if;
  if v_dep is null then
    raise exception 'La factura dice «Depósito: %», que no corresponde a ningún depósito activo del sistema (6 Berna, 7 Calle 5, 3 fábrica).', v_txt
      using errcode = 'check_violation';
  end if;
  return v_dep;
end;
$$;

revoke execute on function comercial.deposito_de_factura(jsonb, uuid) from public, anon, authenticated;

comment on policy depositos_holistor_select_authenticated on comercial.depositos_holistor is
  'D-factura-decide-deposito-1: la ve todo usuario con rol, como gmp.depositos. Sin INSERT, UPDATE ni DELETE: '
  'se fija por migración.';
