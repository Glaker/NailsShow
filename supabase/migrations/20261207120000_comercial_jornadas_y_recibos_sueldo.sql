-- ---------------------------------------------------------------------------
-- Propósito : Control de horas y recibos de sueldo (pedido del codirector
--             técnico, 2026-12-07).
--             · comercial.feriados: feriados nacionales (se pagan x2 si se
--               trabajan) y días no laborables (puentes: se trabajan como un
--               día común). 2026 completo (Res. JGM 164/2025 para los
--               puentes) y los feriados fijos de 2027.
--             · comercial.sueldos_empleado: quién lleva control de horas y
--               su valor día / valor hora vigentes. Lo fija Administración.
--             · comercial.jornadas_trabajo: cada tramo play → pausa, con
--               modalidad PRESENCIAL u HOME_OFFICE. Se editan mientras el mes
--               está abierto; no se borran: se anulan.
--             · comercial.dias_especiales: VACACIONES y DIA_PEDIDO (cuentan
--               como el día trabajado completo). Se anulan, no se borran.
--             · comercial.liquidaciones_sueldo: por empleado y mes, aumento %
--               y bono. Al cerrarla congela valores y total y bloquea las
--               horas del mes; si el aumento se marca como estándar, pasa al
--               valor base del empleado.
-- Reglas    : Invariante 1 (lo cerrado no se modifica), invariante 3
--             (RLS forzada), invariante 6 (auditoría), invariante 9.
--             No es regulado por BPF: vive en comercial y no lo toca gmp.
-- Fecha     : 2026-12-07
-- ---------------------------------------------------------------------------

-- ===========================================================================
-- 1. Feriados
-- ===========================================================================
create table comercial.feriados (
  fecha      date primary key,
  nombre     text not null check (btrim(nombre) <> ''),
  tipo       text not null check (tipo in ('FERIADO', 'NO_LABORABLE')),
  -- Sacar un feriado cargado de más: se marca, no se borra.
  anulado    boolean not null default false,
  cargado_por uuid references core.usuarios(id) default core.usuario_actual(),
  cargado_en  timestamptz not null default now()
);
select core.adjuntar_auditoria('comercial.feriados');
comment on table comercial.feriados is
  'Feriados nacionales (trabajados se pagan x2 el valor hora) y días no laborables con fines turísticos (se trabajan como un día común).';

alter table comercial.feriados enable row level security;
alter table comercial.feriados force  row level security;
grant select on comercial.feriados to authenticated;
grant insert (fecha, nombre, tipo), update (nombre, tipo, anulado)
  on comercial.feriados to authenticated;

create policy feriados_select_todos on comercial.feriados
  for select to authenticated using (true);
comment on policy feriados_select_todos on comercial.feriados is
  'El calendario de feriados es público dentro de la empresa.';
create policy feriados_insert_administracion on comercial.feriados
  for insert to authenticated
  with check (core.es_rol('ADMINISTRACION', 'DIRECCION_TECNICA'));
comment on policy feriados_insert_administracion on comercial.feriados is
  'Administración y Dirección Técnica cargan los feriados del año.';
create policy feriados_update_administracion on comercial.feriados
  for update to authenticated
  using (core.es_rol('ADMINISTRACION', 'DIRECCION_TECNICA'))
  with check (core.es_rol('ADMINISTRACION', 'DIRECCION_TECNICA'));
comment on policy feriados_update_administracion on comercial.feriados is
  'Corregir nombre o tipo, o anular un feriado (pedido del 2026-12-07). Los recibos cerrados no cambian: congelaron su total. Sin DELETE.';

-- ===========================================================================
-- 2. Sueldo de cada empleado con control de horas
-- ===========================================================================
create table comercial.sueldos_empleado (
  empleado_id    uuid primary key references core.usuarios(id),
  valor_dia      numeric(14,2) not null check (valor_dia > 0),
  valor_hora     numeric(14,2) not null check (valor_hora > 0),
  horas_dia      numeric(4,2)  not null default 4 check (horas_dia > 0 and horas_dia <= 12),
  actualizado_por uuid references core.usuarios(id) default core.usuario_actual(),
  actualizado_en  timestamptz not null default now()
);
select core.adjuntar_auditoria('comercial.sueldos_empleado');
comment on table comercial.sueldos_empleado is
  'Valor día (jornada contratada de horas_dia horas, lunes a sábado) y valor hora (base de las extras +50% y de los feriados x2). Lo fija Administración; cada cambio queda en core.auditoria.';

create function comercial.fn_sueldo_empleado()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.actualizado_por := core.usuario_actual();
  new.actualizado_en := now();
  return new;
end;
$$;
create trigger trg_sueldo_empleado
  before insert or update on comercial.sueldos_empleado
  for each row execute function comercial.fn_sueldo_empleado();

alter table comercial.sueldos_empleado enable row level security;
alter table comercial.sueldos_empleado force  row level security;
grant select on comercial.sueldos_empleado to authenticated;
grant insert (empleado_id, valor_dia, valor_hora, horas_dia),
      update (valor_dia, valor_hora, horas_dia)
  on comercial.sueldos_empleado to authenticated;

create policy sueldos_empleado_select_propio on comercial.sueldos_empleado
  for select to authenticated
  using (empleado_id = core.usuario_actual() or core.es_rol('ADMINISTRACION'));
comment on policy sueldos_empleado_select_propio on comercial.sueldos_empleado is
  'Cada uno ve su sueldo; Administración ve todos.';
create policy sueldos_empleado_insert_administracion on comercial.sueldos_empleado
  for insert to authenticated with check (core.es_rol('ADMINISTRACION'));
comment on policy sueldos_empleado_insert_administracion on comercial.sueldos_empleado is
  'Solo Administración da de alta a quien lleva control de horas.';
create policy sueldos_empleado_update_administracion on comercial.sueldos_empleado
  for update to authenticated
  using (core.es_rol('ADMINISTRACION')) with check (core.es_rol('ADMINISTRACION'));
comment on policy sueldos_empleado_update_administracion on comercial.sueldos_empleado is
  'Solo Administración cambia el valor base (aumento como estándar).';

-- ===========================================================================
-- 3. Liquidaciones (antes que las jornadas: las jornadas miran si el mes cerró)
-- ===========================================================================
create table comercial.liquidaciones_sueldo (
  id               uuid primary key default gen_random_uuid(),
  empleado_id      uuid not null references comercial.sueldos_empleado(empleado_id),
  mes              date not null check (extract(day from mes) = 1),
  aumento_pct      numeric(6,2) not null default 0 check (aumento_pct > -100 and aumento_pct <= 500),
  aumento_estandar boolean not null default false,
  bono             numeric(14,2) not null default 0 check (bono >= 0),
  bono_detalle     text,
  valor_dia        numeric(14,2),
  valor_hora       numeric(14,2),
  total            numeric(14,2),
  detalle          jsonb,
  cerrada_en       timestamptz,
  cerrada_por      uuid references core.usuarios(id),
  creada_por       uuid references core.usuarios(id) default core.usuario_actual(),
  creada_en        timestamptz not null default now(),
  constraint liquidaciones_sueldo_unica unique (empleado_id, mes),
  constraint liquidaciones_sueldo_cierre check (
    cerrada_en is null or (total is not null and detalle is not null
                           and valor_dia is not null and valor_hora is not null))
);
select core.adjuntar_auditoria('comercial.liquidaciones_sueldo');
comment on table comercial.liquidaciones_sueldo is
  'Recibo de sueldo de un mes: aumento %, bono y, al cerrar, los valores y el total congelados. Cerrada no se modifica.';

create function comercial.mes_sueldo_cerrado(p_empleado uuid, p_fecha date)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from comercial.liquidaciones_sueldo l
                  where l.empleado_id = p_empleado
                    and l.mes = date_trunc('month', p_fecha)::date
                    and l.cerrada_en is not null);
$$;
revoke execute on function comercial.mes_sueldo_cerrado(uuid, date) from public;
grant execute on function comercial.mes_sueldo_cerrado(uuid, date) to authenticated;

create function comercial.fn_liquidacion_sueldo()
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

  -- Cierre: congela valores con el aumento del mes y bloquea las horas.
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
    update comercial.sueldos_empleado
       set valor_dia = new.valor_dia, valor_hora = new.valor_hora
     where empleado_id = new.empleado_id;
  end if;
  return new;
end;
$$;

-- ===========================================================================
-- 4. Jornadas (play → pausa)
-- ===========================================================================
create table comercial.jornadas_trabajo (
  id          uuid primary key default gen_random_uuid(),
  empleado_id uuid not null references comercial.sueldos_empleado(empleado_id) default core.usuario_actual(),
  inicio      timestamptz not null,
  fin         timestamptz,
  modalidad   text not null default 'PRESENCIAL' check (modalidad in ('PRESENCIAL', 'HOME_OFFICE')),
  anulada_en  timestamptz,
  anulada_por uuid references core.usuarios(id),
  cargada_por uuid references core.usuarios(id) default core.usuario_actual(),
  cargada_en  timestamptz not null default now(),
  constraint jornadas_trabajo_orden check (fin is null or (fin > inicio and fin <= inicio + interval '24 hours'))
);
select core.adjuntar_auditoria('comercial.jornadas_trabajo');
comment on table comercial.jornadas_trabajo is
  'Cada tramo trabajado (play → pausa). Cuenta para el día en que empieza (hora de Argentina). Se edita con el mes abierto; no se borra: se anula.';

create unique index jornadas_trabajo_una_en_curso
  on comercial.jornadas_trabajo (empleado_id) where fin is null and anulada_en is null;
create index jornadas_trabajo_empleado_inicio on comercial.jornadas_trabajo (empleado_id, inicio);

create function comercial.fn_jornada_trabajo()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if old.anulada_en is not null then
      raise exception 'La jornada está anulada: no se edita.' using errcode = 'check_violation';
    end if;
    if comercial.mes_sueldo_cerrado(old.empleado_id, (old.inicio at time zone 'America/Argentina/Buenos_Aires')::date) then
      raise exception 'El mes de esa jornada ya se cerró: no se modifica.' using errcode = 'check_violation';
    end if;
    new.empleado_id := old.empleado_id;
    new.cargada_por := old.cargada_por;
    new.cargada_en := old.cargada_en;
    if new.anulada_en is not null then
      new.anulada_en := now();
      new.anulada_por := core.usuario_actual();
      return new;
    end if;
  else
    new.cargada_por := core.usuario_actual();
    new.cargada_en := now();
    new.anulada_en := null;
    new.anulada_por := null;
  end if;

  if comercial.mes_sueldo_cerrado(new.empleado_id, (new.inicio at time zone 'America/Argentina/Buenos_Aires')::date) then
    raise exception 'El mes de esa jornada ya se cerró: no se carga ni se modifica.' using errcode = 'check_violation';
  end if;
  if new.inicio > now() + interval '1 minute' or new.fin > now() + interval '1 minute' then
    raise exception 'No se cargan horas a futuro.' using errcode = 'check_violation';
  end if;
  if exists (select 1 from comercial.jornadas_trabajo o
              where o.empleado_id = new.empleado_id and o.id <> new.id and o.anulada_en is null
                and tstzrange(o.inicio, coalesce(o.fin, now())) && tstzrange(new.inicio, coalesce(new.fin, now()))) then
    raise exception 'Ese horario se superpone con otra jornada cargada.' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger trg_jornada_trabajo
  before insert or update on comercial.jornadas_trabajo
  for each row execute function comercial.fn_jornada_trabajo();

alter table comercial.jornadas_trabajo enable row level security;
alter table comercial.jornadas_trabajo force  row level security;
grant select on comercial.jornadas_trabajo to authenticated;
grant insert (empleado_id, inicio, fin, modalidad),
      update (inicio, fin, modalidad, anulada_en)
  on comercial.jornadas_trabajo to authenticated;

create policy jornadas_trabajo_select_propio on comercial.jornadas_trabajo
  for select to authenticated
  using (empleado_id = core.usuario_actual() or core.es_rol('ADMINISTRACION'));
comment on policy jornadas_trabajo_select_propio on comercial.jornadas_trabajo is
  'Cada uno ve sus horas; Administración las de todos (recibos de sueldo).';
create policy jornadas_trabajo_insert_propio on comercial.jornadas_trabajo
  for insert to authenticated
  with check (empleado_id = core.usuario_actual() or core.es_rol('ADMINISTRACION'));
comment on policy jornadas_trabajo_insert_propio on comercial.jornadas_trabajo is
  'El empleado carga las suyas (play o a mano); Administración puede cargar por él.';
create policy jornadas_trabajo_update_propio on comercial.jornadas_trabajo
  for update to authenticated
  using (empleado_id = core.usuario_actual() or core.es_rol('ADMINISTRACION'))
  with check (empleado_id = core.usuario_actual() or core.es_rol('ADMINISTRACION'));
comment on policy jornadas_trabajo_update_propio on comercial.jornadas_trabajo is
  'Pausar, corregir horario o anular: el empleado y Administración, con el mes abierto (lo controla trg_jornada_trabajo). Sin DELETE.';

-- ===========================================================================
-- 5. Vacaciones y días pedidos
-- ===========================================================================
create table comercial.dias_especiales (
  id          uuid primary key default gen_random_uuid(),
  empleado_id uuid not null references comercial.sueldos_empleado(empleado_id) default core.usuario_actual(),
  fecha       date not null,
  tipo        text not null check (tipo in ('VACACIONES', 'DIA_PEDIDO')),
  anulado_en  timestamptz,
  anulado_por uuid references core.usuarios(id),
  cargado_por uuid references core.usuarios(id) default core.usuario_actual(),
  cargado_en  timestamptz not null default now()
);
select core.adjuntar_auditoria('comercial.dias_especiales');
comment on table comercial.dias_especiales is
  'Vacaciones y días pedidos: cuentan como la jornada contratada completa sin play ni pausa. Se anulan, no se borran.';
create unique index dias_especiales_uno_por_dia
  on comercial.dias_especiales (empleado_id, fecha) where anulado_en is null;

create function comercial.fn_dia_especial()
returns trigger language plpgsql set search_path = '' as $$
begin
  if comercial.mes_sueldo_cerrado(coalesce(old.empleado_id, new.empleado_id), coalesce(old.fecha, new.fecha)) then
    raise exception 'El mes de ese día ya se cerró: no se modifica.' using errcode = 'check_violation';
  end if;
  if tg_op = 'UPDATE' then
    if old.anulado_en is not null then
      raise exception 'Ese día ya está anulado.' using errcode = 'check_violation';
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
create trigger trg_dia_especial
  before insert or update on comercial.dias_especiales
  for each row execute function comercial.fn_dia_especial();

alter table comercial.dias_especiales enable row level security;
alter table comercial.dias_especiales force  row level security;
grant select on comercial.dias_especiales to authenticated;
grant insert (empleado_id, fecha, tipo), update (anulado_en) on comercial.dias_especiales to authenticated;

create policy dias_especiales_select_propio on comercial.dias_especiales
  for select to authenticated
  using (empleado_id = core.usuario_actual() or core.es_rol('ADMINISTRACION'));
comment on policy dias_especiales_select_propio on comercial.dias_especiales is
  'Cada uno ve los suyos; Administración los de todos.';
create policy dias_especiales_insert_propio on comercial.dias_especiales
  for insert to authenticated
  with check (empleado_id = core.usuario_actual() or core.es_rol('ADMINISTRACION'));
comment on policy dias_especiales_insert_propio on comercial.dias_especiales is
  'El empleado marca vacaciones o día pedido; Administración también.';
create policy dias_especiales_update_propio on comercial.dias_especiales
  for update to authenticated
  using (empleado_id = core.usuario_actual() or core.es_rol('ADMINISTRACION'))
  with check (empleado_id = core.usuario_actual() or core.es_rol('ADMINISTRACION'));
comment on policy dias_especiales_update_propio on comercial.dias_especiales is
  'Solo para anular (trg_dia_especial ignora cualquier otro cambio). Sin DELETE.';

-- ===========================================================================
-- 6. Liquidaciones: trigger y RLS (la tabla se creó en 3)
-- ===========================================================================
create trigger trg_liquidacion_sueldo
  before insert or update on comercial.liquidaciones_sueldo
  for each row execute function comercial.fn_liquidacion_sueldo();

alter table comercial.liquidaciones_sueldo enable row level security;
alter table comercial.liquidaciones_sueldo force  row level security;
grant select on comercial.liquidaciones_sueldo to authenticated;
grant insert (empleado_id, mes, aumento_pct, aumento_estandar, bono, bono_detalle),
      update (aumento_pct, aumento_estandar, bono, bono_detalle, total, detalle, cerrada_en)
  on comercial.liquidaciones_sueldo to authenticated;

create policy liquidaciones_sueldo_select_propio on comercial.liquidaciones_sueldo
  for select to authenticated
  using (empleado_id = core.usuario_actual() or core.es_rol('ADMINISTRACION'));
comment on policy liquidaciones_sueldo_select_propio on comercial.liquidaciones_sueldo is
  'Cada uno ve sus recibos; Administración los de todos.';
create policy liquidaciones_sueldo_insert_administracion on comercial.liquidaciones_sueldo
  for insert to authenticated with check (core.es_rol('ADMINISTRACION'));
comment on policy liquidaciones_sueldo_insert_administracion on comercial.liquidaciones_sueldo is
  'Bono, aumento y cierre del mes son de Administración.';
create policy liquidaciones_sueldo_update_administracion on comercial.liquidaciones_sueldo
  for update to authenticated
  using (core.es_rol('ADMINISTRACION')) with check (core.es_rol('ADMINISTRACION'));
comment on policy liquidaciones_sueldo_update_administracion on comercial.liquidaciones_sueldo is
  'Solo Administración; cerrada ya no se modifica (trg_liquidacion_sueldo). Sin DELETE.';

-- ===========================================================================
-- 7. Datos iniciales: feriados y el sueldo de Agustín Coggiola
-- ===========================================================================
do $$
declare
  v_adm uuid;
  v_emp uuid;
begin
  select id into v_adm from core.usuarios
   where email = 'nailshowargentina@hotmail.com' and rol = 'ADMINISTRACION' and activo;
  select id into v_emp from core.usuarios
   where email = 'salta.agustin@gmail.com' and activo;
  if v_adm is null or v_emp is null then
    raise exception 'Faltan las cuentas de Administración (Diego Segundo) o de Agustín Coggiola.';
  end if;
  perform set_config('request.jwt.claims',
    json_build_object('usuario_id', v_adm::text, 'rol', 'ADMINISTRACION',
                      'roles', json_build_array('ADMINISTRACION'))::text, true);

  insert into comercial.feriados (fecha, nombre, tipo) values
    ('2026-01-01', 'Año Nuevo', 'FERIADO'),
    ('2026-02-16', 'Carnaval', 'FERIADO'),
    ('2026-02-17', 'Carnaval', 'FERIADO'),
    ('2026-03-23', 'Día no laborable con fines turísticos', 'NO_LABORABLE'),
    ('2026-03-24', 'Día Nacional de la Memoria por la Verdad y la Justicia', 'FERIADO'),
    ('2026-04-02', 'Día del Veterano y de los Caídos en Malvinas / Jueves Santo', 'FERIADO'),
    ('2026-04-03', 'Viernes Santo', 'FERIADO'),
    ('2026-05-01', 'Día del Trabajador', 'FERIADO'),
    ('2026-05-25', 'Día de la Revolución de Mayo', 'FERIADO'),
    ('2026-06-15', 'Paso a la Inmortalidad del Gral. Güemes (trasladado)', 'FERIADO'),
    ('2026-06-20', 'Paso a la Inmortalidad del Gral. Belgrano', 'FERIADO'),
    ('2026-07-09', 'Día de la Independencia', 'FERIADO'),
    ('2026-07-10', 'Día no laborable con fines turísticos', 'NO_LABORABLE'),
    ('2026-08-17', 'Paso a la Inmortalidad del Gral. San Martín', 'FERIADO'),
    ('2026-10-12', 'Día del Respeto a la Diversidad Cultural', 'FERIADO'),
    ('2026-11-23', 'Día de la Soberanía Nacional (trasladado)', 'FERIADO'),
    ('2026-12-07', 'Día no laborable con fines turísticos', 'NO_LABORABLE'),
    ('2026-12-08', 'Inmaculada Concepción de María', 'FERIADO'),
    ('2026-12-25', 'Navidad', 'FERIADO'),
    -- 2027: solo los fijos. Los trasladables y los puentes, cuando se publiquen.
    ('2027-01-01', 'Año Nuevo', 'FERIADO'),
    ('2027-02-08', 'Carnaval', 'FERIADO'),
    ('2027-02-09', 'Carnaval', 'FERIADO'),
    ('2027-03-24', 'Día Nacional de la Memoria por la Verdad y la Justicia', 'FERIADO'),
    ('2027-03-25', 'Jueves Santo', 'NO_LABORABLE'),
    ('2027-03-26', 'Viernes Santo', 'FERIADO'),
    ('2027-04-02', 'Día del Veterano y de los Caídos en Malvinas', 'FERIADO'),
    ('2027-05-01', 'Día del Trabajador', 'FERIADO'),
    ('2027-05-25', 'Día de la Revolución de Mayo', 'FERIADO'),
    ('2027-06-20', 'Paso a la Inmortalidad del Gral. Belgrano', 'FERIADO'),
    ('2027-07-09', 'Día de la Independencia', 'FERIADO'),
    ('2027-12-08', 'Inmaculada Concepción de María', 'FERIADO'),
    ('2027-12-25', 'Navidad', 'FERIADO');

  -- Del recibo de noviembre 2026: 22 días = $ 726.600 (valor día 33.027,27);
  -- horas extras 15 h 30 min = $ 129.166,67 → 8.333,33 la hora extra = 1,5 ×
  -- 5.555,56. Administración los ajusta en Recibos de sueldo.
  insert into comercial.sueldos_empleado (empleado_id, valor_dia, valor_hora, horas_dia)
  values (v_emp, 33027.27, 5555.56, 4);
end;
$$;
