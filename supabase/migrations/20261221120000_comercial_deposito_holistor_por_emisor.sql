-- ---------------------------------------------------------------------------
-- Propósito : El número de depósito de Holistor depende de quién factura. En
--             las facturas de Athene (CUIT 30717978575), «Depósito: 1» es Berna
--             (pedido del usuario del 2026-12-21). Desde 20261217120000 esas
--             facturas se rechazaban porque el 1 no estaba en la tabla.
--             · comercial.depositos_holistor gana cuit_emisor. Sin CUIT, la fila
--               vale para los emisores que no tienen números propios: así
--               siguen 6 Berna, 7 Calle 5 y 3 fábrica.
--             · Un emisor con números propios usa solo los suyos: si en una
--               factura de Athene aparece un número que no es el 1, se rechaza
--               en vez de adivinar.
-- Reglas    : D-factura-decide-deposito-1, D-factura-x-1, RN-54 (lo ya
--             cargado no se toca).
-- Fecha     : 2026-12-21
-- ---------------------------------------------------------------------------

alter table comercial.depositos_holistor
  drop constraint depositos_holistor_pkey,
  drop constraint depositos_holistor_deposito_id_key,
  add column cuit_emisor text check (cuit_emisor ~ '^\d{11}$'),
  add constraint depositos_holistor_unico unique nulls not distinct (cuit_emisor, numero);

comment on column comercial.depositos_holistor.cuit_emisor is
  'CUIT del que emite la factura, sin guiones. Nulo: vale para los emisores sin números propios (2026-12-21).';

insert into comercial.depositos_holistor (numero, deposito_id, cuit_emisor)
select 1, d.id, '30717978575' from gmp.depositos d where d.numero = 'BER';

do $$
begin
  if not exists (select 1 from comercial.depositos_holistor where cuit_emisor = '30717978575') then
    raise exception 'No está el depósito BER.';
  end if;
end;
$$;

-- Copia de la vigente (20261217120100) con un cambio: busca primero el número
-- del CUIT de la factura.
create or replace function comercial.deposito_de_factura(p_factura jsonb, p_defecto uuid)
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v_txt  text := nullif(btrim(p_factura ->> 'deposito_holistor'), '');
  v_cuit text := regexp_replace(coalesce(p_factura ->> 'emisor_cuit', ''), '\D', '', 'g');
  v_dep  uuid;
  v_hay  text;
begin
  if v_txt is null then
    return p_defecto;
  end if;
  if v_txt ~ '^\d{1,6}$' then
    select h.deposito_id into v_dep
      from comercial.depositos_holistor h
      join gmp.depositos d on d.id = h.deposito_id and d.activo
     where h.numero = v_txt::integer
       and (h.cuit_emisor = v_cuit
            or (h.cuit_emisor is null
                and not exists (select 1 from comercial.depositos_holistor x where x.cuit_emisor = v_cuit)));
  end if;
  if v_dep is null then
    select string_agg(h.numero || ' ' || d.nombre, ', ' order by h.numero) into v_hay
      from comercial.depositos_holistor h
      join gmp.depositos d on d.id = h.deposito_id and d.activo
     where h.cuit_emisor = v_cuit
        or (h.cuit_emisor is null
            and not exists (select 1 from comercial.depositos_holistor x where x.cuit_emisor = v_cuit));
    raise exception 'La factura dice «Depósito: %», que no corresponde a ningún depósito activo del sistema para ese emisor (%).',
      v_txt, coalesce(v_hay, 'ninguno cargado') using errcode = 'check_violation';
  end if;
  return v_dep;
end;
$$;

revoke execute on function comercial.deposito_de_factura(jsonb, uuid) from public, anon, authenticated;
