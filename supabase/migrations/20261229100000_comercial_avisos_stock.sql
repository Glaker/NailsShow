-- Propósito: avisos «quedan pocas unidades de X en Berna» para la campanita:
--            1. historial de avisos por producto y depósito, y quién leyó cada uno;
--            2. la función que los abre y los cierra, llamada desde la sesión del
--               usuario (sin tarea programada, D-47);
--            3. la vista con lo libre hoy en Berna y en fábrica.
-- Reglas:    D-avisos-stock-1 (pedido del 2026-12-29).
-- Fecha:     2026-12-29

create table comercial.avisos_stock (
  id             uuid primary key default gen_random_uuid(),
  producto_id    uuid not null references gmp.productos(id),
  deposito_id    uuid not null references gmp.depositos(id),
  libre          numeric(14,4) not null,
  venta_diaria   numeric(14,4) not null check (venta_diaria > 0),
  dias_cobertura numeric(10,1) not null,
  libre_fabrica  numeric(14,4) not null,
  creado_en      timestamptz not null default now(),
  resuelto_en    timestamptz,
  constraint avisos_stock_resuelto_despues check (resuelto_en >= creado_en)
);
create unique index avisos_stock_uno_abierto
  on comercial.avisos_stock (producto_id, deposito_id) where resuelto_en is null;
comment on table comercial.avisos_stock is
  'Avisos de poco stock para la venta. Guarda los números del momento del aviso; solo se cierra, no se edita ni se borra.';
comment on column comercial.avisos_stock.libre is
  'Libre para vender en el depósito al avisar: sin lo retenido ni lo reservado (v_disponible_pt).';
comment on column comercial.avisos_stock.libre_fabrica is 'Libre en fábrica (PTF) al avisar.';

create table comercial.avisos_stock_leidos (
  aviso_id   uuid not null references comercial.avisos_stock(id),
  usuario_id uuid not null references core.usuarios(id) default core.usuario_actual(),
  leido_en   timestamptz not null default now(),
  primary key (aviso_id, usuario_id)
);
comment on table comercial.avisos_stock_leidos is 'Qué avisos de stock leyó cada usuario. Cada uno marca los suyos.';

create function comercial.fn_aviso_stock_solo_cierra()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.resuelto_en is not null or new.resuelto_en is null
     or (to_jsonb(new) - 'resuelto_en') is distinct from (to_jsonb(old) - 'resuelto_en') then
    raise exception 'Un aviso de stock no se edita: solo se cierra.' using errcode = 'restrict_violation';
  end if;
  return new;
end;
$$;
revoke execute on function comercial.fn_aviso_stock_solo_cierra() from public, anon, authenticated;
create trigger trg_aviso_stock_solo_cierra
  before update on comercial.avisos_stock
  for each row execute function comercial.fn_aviso_stock_solo_cierra();

-- El borrado lo impide el trigger de auditoría.
select core.adjuntar_auditoria('comercial.avisos_stock');
select core.adjuntar_auditoria('comercial.avisos_stock_leidos');

alter table comercial.avisos_stock enable row level security;
alter table comercial.avisos_stock force  row level security;
alter table comercial.avisos_stock_leidos enable row level security;
alter table comercial.avisos_stock_leidos force  row level security;
revoke all on comercial.avisos_stock, comercial.avisos_stock_leidos from anon, authenticated;
grant select on comercial.avisos_stock to authenticated;
grant select on comercial.avisos_stock_leidos to authenticated;
grant insert (aviso_id) on comercial.avisos_stock_leidos to authenticated;

create policy avisos_stock_select_avisados on comercial.avisos_stock
  for select to authenticated
  using (core.es_rol('VENTAS', 'GERENCIA_PRODUCCION', 'DESPACHO'));
comment on policy avisos_stock_select_avisados on comercial.avisos_stock is
  'D-avisos-stock-1: los avisos son para Ventas, Gerencia de Producción y Despacho. Los escribe solo la función.';
create policy avisos_stock_leidos_select_propios on comercial.avisos_stock_leidos
  for select to authenticated
  using (usuario_id = core.usuario_actual()
         and core.es_rol('VENTAS', 'GERENCIA_PRODUCCION', 'DESPACHO'));
comment on policy avisos_stock_leidos_select_propios on comercial.avisos_stock_leidos is
  'D-avisos-stock-1: cada uno ve lo que leyó.';
create policy avisos_stock_leidos_insert_propios on comercial.avisos_stock_leidos
  for insert to authenticated
  with check (usuario_id = core.usuario_actual()
              and core.es_rol('VENTAS', 'GERENCIA_PRODUCCION', 'DESPACHO'));
comment on policy avisos_stock_leidos_insert_propios on comercial.avisos_stock_leidos is
  'D-avisos-stock-1: cada uno marca como leído a su nombre.';

create function comercial.actualizar_avisos_stock()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- D-avisos-stock-1: los números de la regla, todos acá.
  c_productos constant int := 30;  -- los que más se venden
  c_ventana   constant int := 60;  -- días de venta que se miran
  c_avisa     constant int := 15;  -- avisa si lo libre cubre menos días que estos
  c_cierra    constant int := 20;  -- cierra al cubrir estos o más (el margen evita avisar y cerrar todo el tiempo)
  v_ber uuid;
  v_ptf uuid;
begin
  if not core.es_rol('VENTAS', 'GERENCIA_PRODUCCION', 'DESPACHO') then
    raise exception 'Los avisos de stock son de Ventas, Gerencia de Producción y Despacho.'
      using errcode = 'insufficient_privilege';
  end if;
  -- Si otra sesión lo está haciendo, alcanza con esa.
  if not pg_try_advisory_xact_lock(hashtext('comercial.actualizar_avisos_stock')) then
    return;
  end if;
  select id into strict v_ber from gmp.depositos where numero = 'BER';
  select id into strict v_ptf from gmp.depositos where numero = 'PTF';

  with candidatos as (
    -- Una devolución sin documento es una carga de stock a mano, no una venta
    -- que vuelve: no se resta.
    select m.producto_id, -sum(m.cantidad) / c_ventana as venta_diaria
      from comercial.movimientos_pt m
      join gmp.productos p on p.id = m.producto_id and p.activo and p.tercero_id is null
     where m.deposito_id = v_ber
       and m.ocurrido_en >= now() - make_interval(days => c_ventana)
       and (m.tipo = 'SALIDA_VENTA' or (m.tipo = 'ENTRADA_DEVOLUCION' and m.documento_id is not null))
     group by m.producto_id
    having sum(m.cantidad) < 0
     order by sum(m.cantidad), m.producto_id
     limit c_productos
  ), medidos as (
    select c.producto_id, round(c.venta_diaria, 4) as venta_diaria,
           coalesce(b.disponible, 0) as libre, coalesce(f.disponible, 0) as libre_fabrica,
           coalesce(b.disponible, 0) / c.venta_diaria as dias
      from candidatos c
      left join comercial.v_disponible_pt b on b.producto_id = c.producto_id and b.deposito_id = v_ber
      left join comercial.v_disponible_pt f on f.producto_id = c.producto_id and f.deposito_id = v_ptf
  ), cerrados as (
    update comercial.avisos_stock a set resuelto_en = now()
     where a.resuelto_en is null and a.deposito_id = v_ber
       and not exists (select 1 from medidos m where m.producto_id = a.producto_id and m.dias < c_cierra)
  )
  insert into comercial.avisos_stock (producto_id, deposito_id, libre, venta_diaria, dias_cobertura, libre_fabrica)
  select m.producto_id, v_ber, m.libre, m.venta_diaria, round(m.dias, 1), m.libre_fabrica
    from medidos m
   where m.dias < c_avisa
  on conflict (producto_id, deposito_id) where resuelto_en is null do nothing;
end;
$$;
revoke execute on function comercial.actualizar_avisos_stock() from public, anon;
grant execute on function comercial.actualizar_avisos_stock() to authenticated;
comment on function comercial.actualizar_avisos_stock() is
  'D-avisos-stock-1: abre y cierra los avisos de poco stock en Berna de los productos propios más vendidos. La llama la campanita.';

create view comercial.v_avisos_stock with (security_invoker = true) as
select a.id, a.producto_id, p.codigo_interno, p.nombre as producto, p.solo_reventa,
       a.deposito_id, a.libre, a.venta_diaria, a.dias_cobertura, a.libre_fabrica,
       a.creado_en, a.resuelto_en,
       coalesce(b.disponible, 0) as libre_hoy,
       coalesce(f.disponible, 0) as libre_fabrica_hoy,
       exists (select 1 from comercial.avisos_stock_leidos l
                where l.aviso_id = a.id and l.usuario_id = core.usuario_actual()) as leido
  from comercial.avisos_stock a
  join gmp.productos p on p.id = a.producto_id
  left join comercial.v_disponible_pt b on b.producto_id = a.producto_id and b.deposito_id = a.deposito_id
  left join comercial.v_disponible_pt f on f.producto_id = a.producto_id and f.deposito_numero = 'PTF';
comment on view comercial.v_avisos_stock is
  'Avisos de poco stock con lo libre hoy en el depósito y en fábrica, y si los leyó quien consulta.';
revoke all on comercial.v_avisos_stock from anon, authenticated;
grant select on comercial.v_avisos_stock to authenticated;
