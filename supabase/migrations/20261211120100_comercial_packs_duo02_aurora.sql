-- ---------------------------------------------------------------------------
-- Propósito : Dos packs más para «Armar pack» (D-armado-duo-1), pedido del
--             2026-12-11:
--             · DUO02 «PREP + PRIMER ACIDO» = 1 PREP 8 ml (377) + 1 PRIMER
--               ACIDO NUEVO (387).
--             · 613 «Coleccion Pigmento Aurora x 12 Unidades» = 3 de cada
--               pigmento: 328, 253, 254 y 255.
--             Solo datos: la tabla y el armado ya existen (20261113140000).
-- Reglas    : D-armado-duo-1.
-- Fecha     : 2026-12-11
-- ---------------------------------------------------------------------------

insert into comercial.pack_componentes (pack_id, componente_id, cantidad)
select pack.id, comp.id, x.cantidad
  from (values ('DUO02', '377', 1), ('DUO02', '387', 1),
               ('613', '328', 3), ('613', '253', 3), ('613', '254', 3), ('613', '255', 3))
       as x (pack, componente, cantidad)
  join gmp.productos pack on pack.codigo_interno = x.pack
  join gmp.productos comp on comp.codigo_interno = x.componente
on conflict do nothing;

do $$
begin
  -- Donde los 8 productos existen (producción), tienen que quedar los 6.
  if (select count(*) from gmp.productos
       where codigo_interno in ('DUO02', '613', '377', '387', '328', '253', '254', '255')) = 8
     and (select count(*) from comercial.pack_componentes pc
        join gmp.productos p on p.id = pc.pack_id
       where p.codigo_interno in ('DUO02', '613')) <> 6 then
    raise exception 'DUO02 y 613 no quedaron con sus 6 componentes: revisar los códigos.';
  end if;
end;
$$;
