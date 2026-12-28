-- Propósito: 1. conciliar la cuenta de un cliente: el saldo que informa contra el
--               de la app a una fecha, por empresa; solo la registra Administración;
--            2. la conciliación con proveedores también va por empresa;
--            3. los saldos muestran la última conciliación de cada empresa.
-- Reglas:    D-notas-y-saldos-1 (pedido del 2026-12-28), §2.2 del documento de
--            Administración.
-- Fecha:     2026-12-28

create table comercial.conciliaciones_cliente (
  id              uuid primary key default gen_random_uuid(),
  cliente_id      uuid not null references comercial.clientes(id),
  empresa         text not null check (empresa = 'X' or empresa ~ '^[0-9]{11}$'),
  fecha           date not null,
  saldo_informado numeric(16,2) not null,
  saldo_sistema   numeric(16,2) not null,
  diferencia      numeric(16,2) generated always as (saldo_informado - saldo_sistema) stored,
  observacion     text,
  registrado_por  uuid not null references core.usuarios(id) default core.usuario_actual(),
  registrado_en   timestamptz not null default now(),
  constraint conciliaciones_cliente_diferencia_explicada check (
    saldo_informado = saldo_sistema or length(btrim(coalesce(observacion, ''))) > 0
  )
);
create index conciliaciones_cliente_ultima
  on comercial.conciliaciones_cliente (cliente_id, empresa, fecha desc, registrado_en desc);
comment on table comercial.conciliaciones_cliente is
  'Saldo que informa el cliente contra el de su cuenta con una empresa (CUIT del emisor o X) a una fecha. Append-only.';

alter table comercial.conciliaciones_proveedor
  add column empresa text check (empresa = 'X' or empresa ~ '^[0-9]{11}$');
comment on column comercial.conciliaciones_proveedor.empresa is
  'CUIT del emisor, o X. Nulo: la cuenta entera (anterior al 2026-12-28).';

-- El saldo de la app lo pone la base: no se confía en el que manda la pantalla.
create function comercial.fn_conciliacion_cliente_saldo()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.fecha > comercial.hoy() then
    raise exception 'No se concilia a una fecha futura.' using errcode = 'check_violation';
  end if;
  if exists (select 1 from comercial.v_arranque_cuenta a where a.cliente_id = new.cliente_id and a.fecha > new.fecha) then
    raise exception 'La cuenta arranca del saldo inicial: conciliá a esa fecha o después.' using errcode = 'check_violation';
  end if;
  select coalesce(sum(debe - haber), 0) into new.saldo_sistema
    from comercial.v_cuenta_corriente_clientes
   where cliente_id = new.cliente_id and empresa = new.empresa and fecha <= new.fecha
     and ambiente is distinct from 'HOMOLOGACION';
  return new;
end;
$$;
create trigger trg_conciliacion_cliente_saldo
  before insert on comercial.conciliaciones_cliente
  for each row execute function comercial.fn_conciliacion_cliente_saldo();

create or replace function comercial.fn_conciliacion_proveedor_saldo()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.fecha > comercial.hoy() then
    raise exception 'No se concilia a una fecha futura.' using errcode = 'check_violation';
  end if;
  if exists (select 1 from comercial.v_arranque_cuenta a where a.proveedor_id = new.proveedor_id and a.fecha > new.fecha) then
    raise exception 'La cuenta arranca del saldo inicial: conciliá a esa fecha o después.' using errcode = 'check_violation';
  end if;
  select coalesce(sum(debe - haber), 0) into new.saldo_sistema
    from comercial.v_cuenta_corriente_proveedores
   where proveedor_id = new.proveedor_id and fecha <= new.fecha
     and (new.empresa is null or empresa = new.empresa);
  return new;
end;
$$;

create trigger trg_sellar_autores before insert or update on comercial.conciliaciones_cliente
  for each row execute function core.fn_sellar_autores('registrado_por');
select core.adjuntar_auditoria('comercial.conciliaciones_cliente');

alter table comercial.conciliaciones_cliente enable row level security;
alter table comercial.conciliaciones_cliente force  row level security;
revoke all on comercial.conciliaciones_cliente from anon, authenticated;
grant select, insert on comercial.conciliaciones_cliente to authenticated;

create policy conciliaciones_cliente_select_cuentas on comercial.conciliaciones_cliente
  for select to authenticated
  using (core.es_rol('ADMINISTRACION', 'GERENCIA', 'VENTAS', 'ADMINISTRADOR_SISTEMA', 'GERENCIA_PRODUCCION'));
comment on policy conciliaciones_cliente_select_cuentas on comercial.conciliaciones_cliente is
  'D-notas-y-saldos-1: la ve quien ve las cuentas de clientes.';
create policy conciliaciones_cliente_insert_administracion on comercial.conciliaciones_cliente
  for insert to authenticated
  with check (core.es_rol('ADMINISTRACION') and registrado_por = core.usuario_actual());
comment on policy conciliaciones_cliente_insert_administracion on comercial.conciliaciones_cliente is
  'D-notas-y-saldos-1: con clientes concilia solo Administración.';

-- La última conciliación de cada empresa, al final de cada vista de saldos.
do $$
declare
  r     record;
  v_def text;
begin
  for r in
    select * from (values
      ('v_saldos_clientes', 'conciliaciones_cliente', 'cliente_id'),
      ('v_saldos_proveedores', 'conciliaciones_proveedor', 'proveedor_id')
    ) v(vista, tabla, clave)
  loop
    v_def := rtrim(pg_get_viewdef(('comercial.' || r.vista)::regclass), E'; \n');
    execute format($s$create or replace view comercial.%1$I with (security_invoker = true) as
      select z.*, coalesce(k.conciliaciones, '{}'::jsonb) as conciliaciones
        from (%2$s) z
        left join (select u.%4$I, jsonb_object_agg(u.empresa, jsonb_build_object(
                            'fecha', u.fecha, 'diferencia', u.diferencia)) as conciliaciones
                     from (select distinct on (%4$I, empresa) %4$I, empresa, fecha, diferencia
                             from comercial.%3$I where empresa is not null
                            order by %4$I, empresa, fecha desc, registrado_en desc) u
                    group by u.%4$I) k on k.%4$I = z.%4$I$s$, r.vista, v_def, r.tabla, r.clave);
    execute format('comment on column comercial.%I.conciliaciones is %L', r.vista,
                   'Última conciliación de cada empresa: {CUIT o X: {fecha, diferencia}}.');
  end loop;
end;
$$;
