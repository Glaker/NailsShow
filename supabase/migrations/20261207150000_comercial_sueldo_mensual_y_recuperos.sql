-- ---------------------------------------------------------------------------
-- Propósito : Ajustes al control de horas pedidos por el codirector técnico
--             (2026-12-07), sobre 20261207120000:
--             · El valor día y el valor hora salen del sueldo mensual sobre
--               22 días: valor día = sueldo / dias_base; valor hora = valor
--               día / horas_dia. Noviembre: 726.600 / 22 = 33.027,27 el día,
--               8.256,82 la hora (extra ×1,5 = 12.385,23).
--             · Aumento como estándar: pasa al sueldo mensual (y de ahí al
--               valor día y al valor hora).
--             · comercial.recuperos_horas: un día con menos de la jornada
--               contratada se completa con horas extra de otro día del mismo
--               mes («Recuperar horas»). Se anulan, no se borran.
--             El sábado pasa a ser todo hora extra: es cálculo, vive en
--             src/lib/sueldos.ts.
-- Reglas    : Invariantes 1, 3, 6 y 9. Pedido del codirector técnico.
-- Fecha     : 2026-12-07
-- ---------------------------------------------------------------------------

alter table comercial.sueldos_empleado
  add column sueldo_mensual numeric(14,2) check (sueldo_mensual is null or sueldo_mensual > 0),
  add column dias_base integer not null default 22 check (dias_base between 1 and 31);

comment on column comercial.sueldos_empleado.sueldo_mensual is
  'Sueldo base del mes. Si está, valor_dia = sueldo_mensual / dias_base y valor_hora = valor_dia / horas_dia (los calcula trg_sueldo_empleado).';

create or replace function comercial.fn_sueldo_empleado()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.actualizado_por := core.usuario_actual();
  new.actualizado_en := now();
  if new.sueldo_mensual is not null then
    new.valor_dia := round(new.sueldo_mensual / new.dias_base, 2);
    new.valor_hora := round(new.sueldo_mensual / new.dias_base / new.horas_dia, 2);
  end if;
  return new;
end;
$$;

grant insert (sueldo_mensual, dias_base), update (sueldo_mensual, dias_base)
  on comercial.sueldos_empleado to authenticated;

create or replace function comercial.fn_liquidacion_sueldo()
returns trigger language plpgsql set search_path = '' as $$
declare
  v_base comercial.sueldos_empleado;
  v_f    numeric;
begin
  if tg_op = 'UPDATE' then
    if old.cerrada_en is not null then
      raise exception 'El recibo de % ya está cerrado: no se modifica.', to_char(old.mes, 'MM/YYYY')
        using errcode = 'check_violation';
    end if;
    new.empleado_id := old.empleado_id;
    new.mes := old.mes;
  end if;
  new.mes := date_trunc('month', new.mes)::date;
  if new.cerrada_en is null then
    new.total := null; new.detalle := null; new.valor_dia := null; new.valor_hora := null;
    new.cerrada_por := null;
    return new;
  end if;

  if exists (select 1 from comercial.jornadas_trabajo j
              where j.empleado_id = new.empleado_id and j.anulada_en is null and j.fin is null
                and date_trunc('month', (j.inicio at time zone 'America/Argentina/Buenos_Aires'))::date = new.mes) then
    raise exception 'Hay una jornada en curso (sin pausa) en el mes: hay que pausarla antes de cerrar.'
      using errcode = 'check_violation';
  end if;
  select * into strict v_base from comercial.sueldos_empleado where empleado_id = new.empleado_id;
  v_f := 1 + new.aumento_pct / 100;
  new.valor_dia := round(v_base.valor_dia * v_f, 2);
  new.valor_hora := round(v_base.valor_hora * v_f, 2);
  new.cerrada_en := now();
  new.cerrada_por := core.usuario_actual();
  if new.aumento_estandar and new.aumento_pct <> 0 then
    if v_base.sueldo_mensual is not null then
      update comercial.sueldos_empleado
         set sueldo_mensual = round(v_base.sueldo_mensual * v_f, 2)
       where empleado_id = new.empleado_id;
    else
      update comercial.sueldos_empleado
         set valor_dia = new.valor_dia, valor_hora = new.valor_hora
       where empleado_id = new.empleado_id;
    end if;
  end if;
  return new;
end;
$$;

-- ===========================================================================
-- Recuperar horas
-- ===========================================================================
create table comercial.recuperos_horas (
  id          uuid primary key default gen_random_uuid(),
  empleado_id uuid not null references comercial.sueldos_empleado(empleado_id) default core.usuario_actual(),
  fecha_corta date not null,
  fecha_extra date not null,
  minutos     integer not null check (minutos > 0 and minutos <= 720),
  anulado_en  timestamptz,
  anulado_por uuid references core.usuarios(id),
  cargado_por uuid references core.usuarios(id) default core.usuario_actual(),
  cargado_en  timestamptz not null default now(),
  constraint recuperos_horas_dias_distintos check (fecha_corta <> fecha_extra),
  constraint recuperos_horas_mismo_mes check (date_trunc('month', fecha_corta) = date_trunc('month', fecha_extra))
);
select core.adjuntar_auditoria('comercial.recuperos_horas');
comment on table comercial.recuperos_horas is
  'Minutos de hora extra de fecha_extra que completan la jornada corta de fecha_corta (mismo mes). Se anulan, no se borran.';
create index recuperos_horas_empleado_fecha on comercial.recuperos_horas (empleado_id, fecha_corta);

create function comercial.fn_recupero_horas()
returns trigger language plpgsql set search_path = '' as $$
begin
  if comercial.mes_sueldo_cerrado(coalesce(old.empleado_id, new.empleado_id), coalesce(old.fecha_corta, new.fecha_corta)) then
    raise exception 'El mes ya se cerró: no se recuperan horas.' using errcode = 'check_violation';
  end if;
  if tg_op = 'UPDATE' then
    if old.anulado_en is not null then
      raise exception 'Ese recupero ya está anulado.' using errcode = 'check_violation';
    end if;
    new := old;
    new.anulado_en := now();
    new.anulado_por := core.usuario_actual();
  else
    new.cargado_por := core.usuario_actual();
    new.cargado_en := now();
    new.anulado_en := null;
    new.anulado_por := null;
  end if;
  return new;
end;
$$;
create trigger trg_recupero_horas
  before insert or update on comercial.recuperos_horas
  for each row execute function comercial.fn_recupero_horas();

alter table comercial.recuperos_horas enable row level security;
alter table comercial.recuperos_horas force  row level security;
grant select on comercial.recuperos_horas to authenticated;
grant insert (empleado_id, fecha_corta, fecha_extra, minutos), update (anulado_en)
  on comercial.recuperos_horas to authenticated;

create policy recuperos_horas_select_propio on comercial.recuperos_horas
  for select to authenticated
  using (empleado_id = core.usuario_actual() or core.es_rol('ADMINISTRACION'));
comment on policy recuperos_horas_select_propio on comercial.recuperos_horas is
  'Cada uno ve los suyos; Administración los de todos.';
create policy recuperos_horas_insert_propio on comercial.recuperos_horas
  for insert to authenticated
  with check (empleado_id = core.usuario_actual() or core.es_rol('ADMINISTRACION'));
comment on policy recuperos_horas_insert_propio on comercial.recuperos_horas is
  'El empleado recupera sus horas; Administración también.';
create policy recuperos_horas_update_propio on comercial.recuperos_horas
  for update to authenticated
  using (empleado_id = core.usuario_actual() or core.es_rol('ADMINISTRACION'))
  with check (empleado_id = core.usuario_actual() or core.es_rol('ADMINISTRACION'));
comment on policy recuperos_horas_update_propio on comercial.recuperos_horas is
  'Solo para anular (trg_recupero_horas ignora cualquier otro cambio). Sin DELETE.';

-- Sueldo de Agustín Coggiola: 726.600 sobre 22 días (recibo de noviembre).
do $$
declare v_adm uuid;
begin
  select id into v_adm from core.usuarios
   where email = 'nailshowargentina@hotmail.com' and rol = 'ADMINISTRACION' and activo;
  perform set_config('request.jwt.claims',
    json_build_object('usuario_id', v_adm::text, 'rol', 'ADMINISTRACION',
                      'roles', json_build_array('ADMINISTRACION'))::text, true);
  update comercial.sueldos_empleado s
     set sueldo_mensual = 726600, dias_base = 22
    from core.usuarios u
   where u.id = s.empleado_id and u.email = 'salta.agustin@gmail.com';
  if not found then
    raise exception 'No está el sueldo de Agustín Coggiola.';
  end if;
end;
$$;
