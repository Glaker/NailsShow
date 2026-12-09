-- Propósito : Cerrar saltos de secuencia y modificaciones de registros aprobados hallados
--             en la auditoría de la lógica GMP (2026-12-08). Todo se probó en seco contra
--             la base alojada entre begin/rollback (ver bloque «Pruebas» al final).
--
--             1) Un lote de insumo podía nacer ya APROBADO (o RECHAZADO, EN_ANALISIS,
--                MUESTREADO) por INSERT directo de OPERARIO/CONTROL_CALIDAD/DT/GP:
--                gmp.lote_despachable daba true sin cuarentena, muestreo ni análisis.
--                Ahora, desde una sesión de la aplicación, un lote nace RECIBIDO (o
--                SALDO_APERTURA, que la política ya reserva a DT/Administración).
--             2) Un proveedor podía crearse ya APROBADO por cualquiera de los 10 roles con
--                alta habilitada (p. ej. VENTAS), con aprobado_por sellado a su nombre:
--                se salteaba la aprobación exclusiva de Dirección Técnica. El trigger solo
--                miraba UPDATE.
--             3) Una fórmula VIGENTE se podía devolver a BORRADOR (DT), editarla y volver a
--                aprobarla: el registro aprobado se modificaba. Los componentes y la propia
--                fórmula DADO_DE_BAJA (historia de lo fabricado) tampoco estaban cubiertos.
--             4) Un renglón de una especificación aprobada se podía mover a otra
--                especificación en borrador (cambiando especificacion_id): el trigger solo
--                miraba el estado de la especificación de destino.
--             5) core.auditoria: sin trigger, el dueño de la tabla (postgres) podía UPDATE,
--                DELETE o TRUNCATE. Se agrega el cerrojo (la invariante 2 pasa de «sin
--                políticas» a «imposible»).
--             6) Fechas con la hora de Argentina: la base corre en UTC y entre las 21:00 y
--                las 24:00 de Buenos Aires current_date da «mañana» (el lote vencía 3 horas
--                antes de tiempo) y extract(year from now()) cambiaba de año el 31/12 a las
--                21:00 (numeración de lotes, muestreos y recepciones).
--
-- Reglas    : RN-51, RN-52 (solo se despacha lo aprobado, no vencido y no bloqueado),
--             RN-49/§3.3 (aprobación de proveedor, fórmula y especificación: Dirección
--             Técnica), invariante 1 (nada aprobado se modifica), invariante 2
--             (auditoría append-only).
-- Fecha     : 2026-12-08
--
-- Notas de compatibilidad: los controles de (1) y (2) se aplican solo cuando la sesión es
-- `authenticated` o `anon` (PostgREST). Las funciones SECURITY DEFINER, las migraciones y
-- las fixtures de prueba que insertan como `postgres` no se ven afectadas.

-- ---------------------------------------------------------------------------------------
-- 1) Lote de insumo: nace RECIBIDO.
-- ---------------------------------------------------------------------------------------
create or replace function gmp.fn_validar_lote_insumo()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
declare
  v_insumo gmp.insumos_catalogo%rowtype;
begin
  -- RN-51: el circuito (cuarentena, muestreo, análisis, dictamen) no se saltea
  -- naciendo en un estado más avanzado.
  if current_user in ('authenticated', 'anon')
     and new.estado not in ('RECIBIDO', 'SALDO_APERTURA') then
    raise exception 'Un lote ingresa recibido y avanza por el circuito de calidad: no puede ingresar en estado «%».',
      lower(new.estado::text)
      using errcode = 'check_violation';
  end if;

  select * into v_insumo from gmp.insumos_catalogo where id = new.insumo_id;

  if not found then
    raise exception 'El insumo % no existe en el catálogo.', new.insumo_id;
  end if;

  if new.estado = 'SALDO_APERTURA' then
    new.cantidad_bultos := coalesce(new.cantidad_bultos, 1);

    if new.deposito_actual_id is null then
      select id into new.deposito_actual_id from gmp.depositos where numero = 'APE';
    end if;

    return new;
  end if;

  -- La unidad del catálogo está pendiente de confirmación: las cantidades del
  -- lote no serían verificables contra nada.
  if v_insumo.unidad_medida is null then
    raise exception
      '«%» no tiene unidad de medida confirmada en el catálogo. No se puede recepcionar hasta que la planta la defina.',
      v_insumo.nombre
      using errcode = 'check_violation';
  end if;

  -- RN-01: una materia prima no se recepciona sin protocolo de análisis.
  if v_insumo.requiere_protocolo and coalesce(new.protocolo_recibido, false) = false then
    raise exception
      'RN-01: «%» exige protocolo de análisis del fabricante para ser recepcionado (I.20.1 paso 5).',
      v_insumo.nombre
      using errcode = 'check_violation';
  end if;

  -- RN-03: los pigmentos se pesan antes de continuar el proceso.
  if v_insumo.requiere_pesada_recepcion and new.peso_pigmento_kg is null then
    raise exception
      'RN-03: «%» se pesa durante la recepción; falta el peso en kg (I.20.1 paso 5).',
      v_insumo.nombre
      using errcode = 'check_violation';
  end if;

  -- Sin lote del proveedor, la trazabilidad hacia atrás la sostiene el remito
  -- (D-unidad-solo-materia-prima-2). Sin ninguno de los dos no queda nada.
  if new.lote_proveedor is null and not exists (
    select 1 from gmp.recepciones r
     where r.id = new.recepcion_id and r.numero_remito is not null
  ) then
    raise exception
      'Falta el lote del proveedor de «%». Solo se puede omitir si la recepción tiene número de remito.',
      v_insumo.nombre
      using errcode = 'check_violation';
  end if;

  -- RN-48 y cuarentena por tipo: el lote no nace sin destino.
  if new.deposito_actual_id is null then
    new.deposito_actual_id := gmp.deposito_por_defecto(new.insumo_id);
  end if;

  return new;
end;
$function$;

-- ---------------------------------------------------------------------------------------
-- 2) Proveedor: nace pendiente salvo que lo dé de alta Dirección Técnica.
--    Función y trigger nuevos (el de UPDATE no se toca).
-- ---------------------------------------------------------------------------------------
create or replace function gmp.fn_proveedor_alta_aprobacion()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
begin
  if new.estado_aprobacion is distinct from 'PENDIENTE'
     and current_user in ('authenticated', 'anon')
     and not core.es_rol('DIRECCION_TECNICA') then
    raise exception 'Un proveedor se da de alta pendiente: solo Dirección Técnica lo aprueba o lo rechaza.'
      using errcode = 'insufficient_privilege';
  end if;

  -- Quién aprobó y cuándo lo pone la base, no el cliente (si no, Dirección Técnica
  -- podría sellar la aprobación a nombre de otra persona, o el alta falla por no
  -- traer autor: proveedores_veredicto_con_autor).
  if new.estado_aprobacion is distinct from 'PENDIENTE'
     and current_user in ('authenticated', 'anon') then
    new.aprobado_por := core.usuario_actual();
    new.aprobado_en  := now();
  end if;
  return new;
end;
$function$;

drop trigger if exists trg_proveedor_alta_aprobacion on gmp.proveedores;
create trigger trg_proveedor_alta_aprobacion
  before insert on gmp.proveedores
  for each row execute function gmp.fn_proveedor_alta_aprobacion();

-- ---------------------------------------------------------------------------------------
-- 3) Fórmulas: lo aprobado no vuelve a borrador y lo dado de baja no se toca.
-- ---------------------------------------------------------------------------------------
create or replace function gmp.fn_formula_vigente_campos()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
begin
  if old.estado = 'VIGENTE' then
    if new.estado = 'VIGENTE' then
      if (to_jsonb(new) - 'densidad_producto' - 'densidad_temp_c')
         is distinct from (to_jsonb(old) - 'densidad_producto' - 'densidad_temp_c') then
        raise exception
          'Una fórmula vigente no se edita: la corrección se hace con una versión nueva. '
          'Solo se puede cargar o corregir la densidad medida del producto.'
          using errcode = 'restrict_violation';
      end if;
    elsif new.estado = 'DADO_DE_BAJA' then
      -- Única salida de una vigente: la reemplaza otra (fn_formula_aprobacion).
      if (to_jsonb(new) - 'estado' - 'vigencia_hasta') is distinct from (to_jsonb(old) - 'estado' - 'vigencia_hasta') then
        raise exception 'Al dar de baja una fórmula vigente solo cambian su estado y su fecha de baja.'
          using errcode = 'restrict_violation';
      end if;
    else
      raise exception
        'Una fórmula vigente no vuelve a borrador: la corrección se hace con una versión nueva.'
        using errcode = 'restrict_violation';
    end if;
  elsif old.estado = 'DADO_DE_BAJA' then
    if to_jsonb(new) is distinct from to_jsonb(old) then
      raise exception
        'Una fórmula dada de baja no se modifica ni se reactiva: es el registro de lo que se fabricó con ella. '
        'Si hace falta volver a usarla, se emite una versión nueva.'
        using errcode = 'restrict_violation';
    end if;
  end if;
  return new;
end;
$function$;

create or replace function gmp.fn_componente_inmutable()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
declare
  v_estado gmp.estado_documento_enum;
begin
  -- Se mira la fórmula de origen y la de destino: mover un componente de una
  -- fórmula aprobada a un borrador también la modifica.
  select estado into v_estado
    from gmp.formulas_fabricacion
   where id = coalesce(new.formula_id, old.formula_id);

  if tg_op = 'UPDATE' and v_estado = 'BORRADOR' then
    select estado into v_estado from gmp.formulas_fabricacion where id = old.formula_id;
  end if;

  if v_estado <> 'BORRADOR' then
    raise exception
      'La fórmula está % y no se modifica. Emitir una versión nueva y dar de baja esta.',
      case v_estado when 'VIGENTE' then 'vigente' else 'dada de baja' end
      using errcode = 'restrict_violation';
  end if;

  return coalesce(new, old);
end;
$function$;

-- ---------------------------------------------------------------------------------------
-- 4) Especificaciones: un renglón de una aprobada no se muda a un borrador.
-- ---------------------------------------------------------------------------------------
create or replace function gmp.fn_especificacion_editable()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
declare
  v_id     uuid;
  v_estado gmp.estado_documento_enum;
begin
  if tg_table_name = 'especificaciones' then
    if tg_op = 'UPDATE' and old.estado <> 'BORRADOR' then
      -- Única salida de una vigente: darla de baja cuando la reemplaza otra.
      if old.estado = 'VIGENTE' and new.estado = 'DADO_DE_BAJA'
         and (to_jsonb(new) - 'estado') = (to_jsonb(old) - 'estado') then
        if not core.es_rol('DIRECCION_TECNICA') then
          raise exception 'Da de baja una especificación Dirección Técnica.' using errcode = 'insufficient_privilege';
        end if;
        return new;
      end if;
      raise exception 'La especificación % v% está %: no se edita, se emite la versión siguiente.',
        old.codigo_poe, old.version, lower(old.estado::text) using errcode = 'restrict_violation';
    end if;
    if tg_op = 'INSERT' and new.estado <> 'BORRADOR' then
      raise exception 'Una especificación nace en borrador.' using errcode = 'check_violation';
    end if;
    if tg_op = 'INSERT' then
      new.aprobada_por := null;
      new.aprobada_en  := null;
      return new;
    end if;

    -- UPDATE de un borrador.
    new.aprobada_por := old.aprobada_por;
    new.aprobada_en  := old.aprobada_en;
    if new.estado = 'VIGENTE' then
      if not core.es_rol('DIRECCION_TECNICA') then
        raise exception 'Aprueba la especificación Dirección Técnica.' using errcode = 'insufficient_privilege';
      end if;
      if not exists (select 1 from gmp.espec_parametros where especificacion_id = new.id and not quitado) then
        raise exception 'Una especificación sin requisitos no se aprueba.' using errcode = 'check_violation';
      end if;
      if exists (select 1 from gmp.especificaciones
                  where codigo_poe = new.codigo_poe and variedad is not distinct from new.variedad
                    and estado = 'VIGENTE' and id <> new.id) then
        raise exception 'Ya hay una versión vigente de %: se reemplaza aprobando con la función, que la da de baja.',
          new.codigo_poe using errcode = 'unique_violation';
      end if;
      new.aprobada_por   := core.usuario_actual();
      new.aprobada_en    := now();
      new.vigencia_desde := coalesce(new.vigencia_desde,
                                     (now() at time zone 'America/Argentina/Buenos_Aires')::date);
    end if;
    return new;
  end if;

  -- Renglones: se mira la especificación de origen (old) y la de destino (new).
  for v_id in
    select x from (values (new.especificacion_id),
                          (case when tg_op = 'UPDATE' then old.especificacion_id end)) as t(x)
     where x is not null
  loop
    select estado into v_estado from gmp.especificaciones where id = v_id;
    if v_estado <> 'BORRADOR' then
      raise exception 'La especificación ya no está en borrador: sus renglones no cambian.' using errcode = 'restrict_violation';
    end if;
  end loop;
  return new;
end;
$function$;

-- ---------------------------------------------------------------------------------------
-- 5) core.auditoria: append-only también para el dueño de la tabla.
-- ---------------------------------------------------------------------------------------
create or replace function core.fn_auditoria_append_only()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
begin
  raise exception 'core.auditoria es append-only: no admite % (invariante 2).', tg_op
    using errcode = 'restrict_violation';
end;
$function$;

drop trigger if exists trg_auditoria_append_only on core.auditoria;
create trigger trg_auditoria_append_only
  before update or delete on core.auditoria
  for each row execute function core.fn_auditoria_append_only();

drop trigger if exists trg_auditoria_no_truncate on core.auditoria;
create trigger trg_auditoria_no_truncate
  before truncate on core.auditoria
  for each statement execute function core.fn_auditoria_append_only();

-- ---------------------------------------------------------------------------------------
-- 6) Fechas de Argentina (la base corre en UTC).
-- ---------------------------------------------------------------------------------------
create or replace function gmp.impedimento_despacho(p_lote_id uuid)
 returns text
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare
  v_lote    gmp.lotes_insumo%rowtype;
  v_motivos text;
begin
  select * into v_lote from gmp.lotes_insumo where id = p_lote_id;

  if not found then
    return 'El lote no existe.';
  end if;

  -- RN-51: liberado quiere decir APROBADO. Ningún otro estado despacha, y el
  -- rechazado menos que ninguno.
  if v_lote.estado <> 'APROBADO' then
    return format(
      'RN-51: el lote %s está en estado %s. Solo se despacha material aprobado.',
      v_lote.numero_registro_interno, v_lote.estado
    );
  end if;

  -- Un lote vencido está liberado y sin embargo no se puede despachar. No es
  -- un bloqueo registrado: es una condición del propio lote que se cumple sola
  -- con el paso del tiempo, así que se evalúa acá y no en `bloqueos_lote`.
  -- Hoy de Argentina: current_date es UTC y adelantaba el vencimiento 3 horas.
  if v_lote.plazo_validez is not null
     and v_lote.plazo_validez < (now() at time zone 'America/Argentina/Buenos_Aires')::date then
    return format(
      'El lote %s venció el %s.',
      v_lote.numero_registro_interno, to_char(v_lote.plazo_validez, 'DD/MM/YYYY')
    );
  end if;

  -- RN-52: el bloqueo por retiro de mercado pesa sobre un lote aprobado y
  -- vigente. Es el caso que la regla existe para cubrir.
  select string_agg(motivo::text || ' (' || detalle || ')', '; ' order by bloqueado_en)
    into v_motivos
    from gmp.bloqueos_lote
   where lote_insumo_id = p_lote_id
     and not levantado;

  if v_motivos is not null then
    return format('RN-52: el lote %s está bloqueado — %s',
                  v_lote.numero_registro_interno, v_motivos);
  end if;

  return null;
end;
$function$;

create or replace function gmp.impedimento_consumo(p_lote_id uuid)
 returns text
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare
  v_lote    gmp.lotes_insumo%rowtype;
  v_motivos text;
begin
  select * into v_lote from gmp.lotes_insumo where id = p_lote_id;
  if not found then
    return 'El lote no existe.';
  end if;

  -- El lote aprobado se rige exactamente por la regla de despacho: una sola
  -- implementación de RN-51/RN-52 para el material con circuito de calidad.
  if v_lote.estado = 'APROBADO' then
    return gmp.impedimento_despacho(p_lote_id);
  end if;

  if v_lote.estado <> 'SALDO_APERTURA' then
    return format(
      'RN-51: el lote %s está en estado %s. En producción solo se usa material aprobado o saldo de apertura.',
      v_lote.numero_registro_interno, v_lote.estado
    );
  end if;

  -- Saldo de apertura (R-05). Las dos condiciones que impedimento_despacho
  -- evalúa después del estado se aplican igual.
  if v_lote.plazo_validez is not null
     and v_lote.plazo_validez < (now() at time zone 'America/Argentina/Buenos_Aires')::date then
    return format(
      'El lote %s venció el %s.',
      v_lote.numero_registro_interno, to_char(v_lote.plazo_validez, 'DD/MM/YYYY')
    );
  end if;

  select string_agg(motivo::text || ' (' || detalle || ')', '; ' order by bloqueado_en)
    into v_motivos
    from gmp.bloqueos_lote
   where lote_insumo_id = p_lote_id
     and not levantado;

  if v_motivos is not null then
    return format('RN-52: el lote %s está bloqueado — %s',
                  v_lote.numero_registro_interno, v_motivos);
  end if;

  return null;
end;
$function$;

create or replace function gmp.impedimento_despacho_orden(p_orden_id uuid)
 returns text
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare
  v_orden   gmp.ordenes_produccion%rowtype;
  v_motivos text;
begin
  select * into v_orden from gmp.ordenes_produccion where id = p_orden_id;
  if not found then
    return 'El lote no existe.';
  end if;

  -- RN-51: liberado por Dirección Técnica.
  if v_orden.estado <> 'LIBERADA' then
    return format('El lote %s (%s) no está liberado por Dirección Técnica: está %s.',
                  v_orden.numero_lote, v_orden.numero, lower(v_orden.estado::text));
  end if;

  -- Liberado pero vencido: no sale (mismo criterio que el insumo).
  if v_orden.vencimiento is not null
     and v_orden.vencimiento < (now() at time zone 'America/Argentina/Buenos_Aires')::date then
    return format('El lote %s venció el %s.', v_orden.numero_lote, to_char(v_orden.vencimiento, 'DD/MM/YYYY'));
  end if;

  -- RN-52: bloqueo vigente (retiro de mercado, no conformidad, decisión manual).
  select string_agg(motivo::text || ' (' || detalle || ')', '; ' order by bloqueado_en)
    into v_motivos
    from gmp.bloqueos_lote
   where orden_id = p_orden_id and not levantado;
  if v_motivos is not null then
    return format('RN-52: el lote %s está bloqueado — %s', v_orden.numero_lote, v_motivos);
  end if;

  return null;
end;
$function$;

-- Año de la numeración: el de Buenos Aires, no el de UTC.
create or replace function gmp.fn_numerar_lote_insumo()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
declare
  v_anio integer := extract(year from now() at time zone 'America/Argentina/Buenos_Aires')::integer;
begin
  if new.numero_registro_interno is not null and btrim(new.numero_registro_interno) <> '' then
    return new;
  end if;

  if new.estado = 'SALDO_APERTURA' then
    new.numero_registro_interno :=
      'AP-' || lpad(gmp.siguiente_numero('registro_interno_apertura', v_anio)::text, 5, '0')
      || '/' || v_anio::text;
  else
    new.numero_registro_interno :=
      'RI-' || lpad(gmp.siguiente_numero('registro_interno', v_anio)::text, 5, '0')
      || '/' || v_anio::text;
  end if;

  return new;
end;
$function$;

create or replace function gmp.fn_numerar_muestreo()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
declare
  v_anio integer := extract(year from coalesce(new.fecha_hora, now()) at time zone 'America/Argentina/Buenos_Aires')::integer;
begin
  if new.numero is null or btrim(new.numero) = '' then
    new.numero := 'M-' || lpad(gmp.siguiente_numero('muestreo', v_anio)::text, 5, '0')
                  || '/' || v_anio::text;
  end if;
  return new;
end;
$function$;

create or replace function gmp.fn_numerar_recepcion()
 returns trigger
 language plpgsql
 set search_path to ''
as $function$
declare
  v_anio integer := extract(year from coalesce(new.fecha_hora, now()) at time zone 'America/Argentina/Buenos_Aires')::integer;
begin
  if new.numero is null or btrim(new.numero) = '' then
    new.numero := lpad(gmp.siguiente_numero('recepcion', v_anio)::text, 5, '0')
                  || '/' || v_anio::text;
  end if;
  return new;
end;
$function$;

-- ---------------------------------------------------------------------------------------
-- Pruebas (probadas en seco, begin/rollback, contra la base alojada, antes de entregar):
--   * insert gmp.lotes_insumo estado APROBADO como authenticated -> debe fallar «no puede nacer aprobado».
--   * insert gmp.proveedores estado APROBADO como VENTAS -> insufficient_privilege; como DT -> ok.
--   * update gmp.formulas_fabricacion set estado='BORRADOR' sobre una VIGENTE -> restrict_violation.
--   * aprobar una versión nueva (da de baja la anterior) -> sigue funcionando.
--   * update gmp.formula_componentes de una fórmula DADO_DE_BAJA -> restrict_violation.
--   * update gmp.espec_parametros set especificacion_id=<borrador> de una VIGENTE -> restrict_violation.
--   * update/delete/truncate sobre core.auditoria como postgres -> restrict_violation.
