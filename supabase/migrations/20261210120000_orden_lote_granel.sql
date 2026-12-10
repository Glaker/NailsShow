-- ---------------------------------------------------------------------------
-- Propósito : Asociar una orden de producción a un lote de su granel
--             (opcional). Pedido del 2026-12-10: llegaron dos bidones de
--             200 L de monómero (101MONO); con uno se envasa 250 ml y con el
--             otro 100 ml, y tiene que quedar asentado qué bidón fue a cuál.
--             · gmp.ordenes_produccion.lote_insumo_id: el lote, de un insumo
--               de la fórmula de la orden (o de su sustituto), de Nail Show.
--             · Se elige al abrir la orden o después con
--               comercial.asociar_lote_orden, mientras la materia prima no se
--               haya descontado.
--             · comercial.descontar_insumo_orden: el lote asociado sale
--               primero; si no alcanza, sigue con los demás como siempre.
-- Reglas    : RN-13 (el descuento sigue usando solo lotes consumibles),
--             invariante 1 (descontada la MP, el lote asociado no cambia).
-- Fecha     : 2026-12-10
-- ---------------------------------------------------------------------------

alter table gmp.ordenes_produccion
  add column lote_insumo_id uuid references gmp.lotes_insumo(id);
comment on column gmp.ordenes_produccion.lote_insumo_id is
  'Lote del granel con que se hace la orden (opcional, 2026-12-10): al descontar la materia prima sale primero de este lote.';
create index ordenes_produccion_lote_insumo_idx on gmp.ordenes_produccion (lote_insumo_id)
  where lote_insumo_id is not null;

create function gmp.fn_orden_lote_granel()
  returns trigger
  language plpgsql
  set search_path to ''
as $$
declare
  v_lote gmp.lotes_insumo%rowtype;
begin
  if new.lote_insumo_id is null then
    return new;
  end if;
  select * into v_lote from gmp.lotes_insumo where id = new.lote_insumo_id;
  if v_lote.tercero_id is not null then
    raise exception 'El lote % es de un cliente tercerizado: la orden usa materia prima de Nail Show.',
      v_lote.numero_registro_interno using errcode = 'check_violation';
  end if;
  if not exists (select 1 from gmp.formula_componentes where formula_id = new.formula_id and insumo_id = v_lote.insumo_id)
     and not exists (select 1 from gmp.orden_sustituciones where orden_id = new.id and insumo_reemplazo_id = v_lote.insumo_id) then
    raise exception 'El lote % es de un insumo que la fórmula de la orden no lleva.',
      v_lote.numero_registro_interno using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger trg_orden_lote_granel
  before insert or update of lote_insumo_id on gmp.ordenes_produccion
  for each row execute function gmp.fn_orden_lote_granel();

CREATE OR REPLACE FUNCTION gmp.fn_orden_inmutable()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_falta text;
  -- D-orden-producto-1: la especificación que faltaba la completa DT, solo
  -- dentro de gmp.asignar_especificacion_orden (de vacía a una).
  v_libres text[] := array['estado','cantidad_obtenida','unidades_obtenidas','observaciones','terminada_por',
                           'terminada_en','liberada_por','liberada_en','motivo_cierre']
                     || case when coalesce(current_setting('gmp.asignando_especificacion', true), '') = old.id::text
                              and old.especificacion_id is null
                             then array['especificacion_id'] else '{}'::text[] end
                     -- NUEVO (2026-12-10): el lote del granel, solo desde comercial.asociar_lote_orden.
                     || case when coalesce(current_setting('gmp.asociando_lote', true), '') = old.id::text
                             then array['lote_insumo_id'] else '{}'::text[] end;
begin
  if (to_jsonb(new) - v_libres) is distinct from (to_jsonb(old) - v_libres) then
    raise exception 'El número, el lote y el vencimiento de la orden % no cambian.', old.numero
      using errcode = 'restrict_violation';
  end if;
  -- D-liberar-antes-1: liberada antes de terminar el envasado, la orden
  -- admite un único cambio más: el cierre del envasado, que deja lo obtenido
  -- y quién lo cerró. Solo desde comercial.registrar_tanda.
  if old.estado = 'LIBERADA' and new.estado = 'LIBERADA' and old.terminada_en is null
     and coalesce(current_setting('gmp.cerrando_envasado', true), '') = old.id::text then
    if (to_jsonb(new) - array['cantidad_obtenida','unidades_obtenidas','terminada_por','terminada_en'])
       is distinct from (to_jsonb(old) - array['cantidad_obtenida','unidades_obtenidas','terminada_por','terminada_en']) then
      raise exception 'Al cerrar el envasado de la orden % solo se carga lo obtenido.', old.numero
        using errcode = 'restrict_violation';
    end if;
    new.terminada_por := core.usuario_actual();
    new.terminada_en  := now();
    return new;
  end if;
  if old.estado in ('LIBERADA', 'RECHAZADA', 'ANULADA') then
    raise exception 'La orden % está %: no se modifica.', old.numero, lower(old.estado::text)
      using errcode = 'restrict_violation';
  end if;
  if new.estado is distinct from old.estado and not (
       (old.estado = 'ABIERTA'   and new.estado in ('TERMINADA', 'ANULADA', 'LIBERADA', 'RECHAZADA'))
    or (old.estado = 'TERMINADA' and new.estado in ('LIBERADA', 'RECHAZADA'))
  ) then
    raise exception 'Una orden no pasa de % a %.', old.estado, new.estado using errcode = 'check_violation';
  end if;

  -- Firmas: solo las pone la transición.
  new.terminada_por := old.terminada_por;
  new.terminada_en  := old.terminada_en;
  new.liberada_por  := old.liberada_por;
  new.liberada_en   := old.liberada_en;

  if new.estado = 'TERMINADA' and old.estado = 'ABIERTA' then
    if not core.es_rol('GERENCIA_PRODUCCION', 'DIRECCION_TECNICA') then
      raise exception 'Termina la orden Gerencia de Producción.' using errcode = 'insufficient_privilege';
    end if;
    if not exists (select 1 from gmp.op_etapas where orden_id = new.id and etapa = 'FRACCIONAMIENTO') then
      raise exception 'Falta registrar el fraccionamiento.' using errcode = 'check_violation';
    end if;
    new.terminada_por := core.usuario_actual();
    new.terminada_en  := now();
  end if;

  -- D-liberar-antes-1: también desde ABIERTA, con los mismos requisitos.
  if new.estado in ('LIBERADA', 'RECHAZADA') and old.estado in ('ABIERTA', 'TERMINADA') then
    if not core.es_rol('DIRECCION_TECNICA') then
      raise exception 'Libera o rechaza el lote Dirección Técnica.' using errcode = 'insufficient_privilege';
    end if;
    if new.estado = 'LIBERADA' then
      select string_agg(lower(etapa::text) || ' ' || falta, ', ') into v_falta
        from gmp.faltantes_liberacion(new.id);
      if v_falta is not null then
        raise exception 'Todavía no se puede liberar: %.', v_falta using errcode = 'check_violation';
      end if;
      if exists (select 1 from gmp.op_etapas where orden_id = new.id and etapa = 'CC_GRANEL'
                  and not coalesce((datos ->> 'no_aplica')::boolean, false)
                  and coalesce((datos ->> 'aprobado')::boolean, false) is false) then
        raise exception 'El granel no está aprobado en su registro R.50.10.1: el lote no se libera.'
          using errcode = 'check_violation';
      end if;
      -- NUEVO (D-rectificar-etapa-1): los datos vigentes, rectificación incluida.
      if exists (select 1 from gmp.op_etapas where orden_id = new.id and etapa = 'CC_PT'
                  and coalesce((gmp.datos_vigentes(id, datos) ->> 'aprobado')::boolean, false) is false) then
        raise exception 'El control de calidad del producto terminado no está aprobado.'
          using errcode = 'check_violation';
      end if;
    end if;
    new.liberada_por := core.usuario_actual();
    new.liberada_en  := now();
  end if;

  return new;
end;
$function$
;

CREATE OR REPLACE FUNCTION comercial.descontar_insumo_orden(p_consumo uuid, p_motivo text)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_c        comercial.orden_consumos%rowtype;
  v_nombre   text;
  v_ficha    text;
  v_articulo uuid;
  v_restante numeric(16,4);
  v_toma     numeric(16,4);
  v_saldo_ficha numeric;  -- NUEVO (2026-11-26)
  v_retenido numeric(16,4);
  pos        record;
  v_lote_orden uuid;  -- NUEVO (2026-12-10)
begin
  if not core.es_rol('GERENCIA_PRODUCCION') then
    raise exception 'Descontar insumos de una orden es de Gerencia de Producción.' using errcode = 'insufficient_privilege';
  end if;
  select * into v_c from comercial.orden_consumos where id = p_consumo;
  select nombre, lower(unidad_medida) into v_nombre, v_ficha from gmp.insumos_catalogo where id = v_c.insumo_id;
  v_articulo := comercial.articulo_de_insumo(v_c.insumo_id);
  v_restante := v_c.cantidad;
  -- NUEVO (2026-12-10): el lote asociado a la orden sale primero.
  select lote_insumo_id into v_lote_orden from gmp.ordenes_produccion where id = v_c.orden_id;
  for pos in
    select s.lote_insumo_id, s.deposito_id, s.saldo, l.unidad
      from comercial.v_saldos_stock s
      join gmp.lotes_insumo l on l.id = s.lote_insumo_id
     where s.articulo_id = v_articulo and s.saldo > 0 and l.tercero_id is null
       and gmp.lote_consumible(s.lote_insumo_id)
     order by (l.id = v_lote_orden) is true desc, l.plazo_validez nulls last, l.creado_en, l.numero_registro_interno, s.deposito_id
  loop
    -- NUEVO (2026-11-26): lote en otra unidad que la ficha: se convierte.
    v_saldo_ficha := comercial.convertir_cantidad(pos.saldo, pos.unidad, v_ficha,
                       comercial.densidad_insumo(v_c.insumo_id));
    if v_saldo_ficha is null then
      raise exception 'El lote de % está en % y la ficha en %: para convertirlo hace falta la densidad. Cargala en Densidades y volvé a intentar.',
        v_nombre, pos.unidad, v_ficha using errcode = 'check_violation';
    end if;
    v_toma := least(v_restante, v_saldo_ficha);
    insert into comercial.movimientos_stock
      (articulo_id, lote_insumo_id, deposito_id, tipo, cantidad, motivo, documento_tipo, documento_id)
    values
      (v_articulo, pos.lote_insumo_id, pos.deposito_id, 'SALIDA_CONSUMO_PRODUCCION', -(case when v_toma >= round(v_saldo_ficha, 4) then pos.saldo
              else least(pos.saldo, round(comercial.convertir_cantidad(v_toma, v_ficha, pos.unidad,
                         comercial.densidad_insumo(v_c.insumo_id)), 4)) end), p_motivo,
       'ORDEN_CONSUMO', v_c.id);
    v_restante := v_restante - v_toma;
    exit when v_restante <= 0;
  end loop;

  if v_restante > 0 then
    -- Lo que queda y no se puede usar (cuarentena, análisis, vencido).
    select coalesce(sum(s.saldo), 0) into v_retenido
      from comercial.v_saldos_stock s join gmp.lotes_insumo l on l.id = s.lote_insumo_id
     where s.articulo_id = v_articulo and s.saldo > 0 and l.tercero_id is null
       and not gmp.lote_consumible(s.lote_insumo_id);
    raise exception 'No alcanza %: faltan % %.%', v_nombre, v_restante, v_c.unidad,
      case when v_retenido > 0
           then ' Hay más en stock, pero sin aprobar: calidad tiene que liberarlo antes de usarlo.'
           else ' Si está en planta, falta registrarlo (recepción o ajuste). No se cargó nada.' end
      using errcode = 'check_violation';
  end if;
end;
$function$
;

create function comercial.asociar_lote_orden(p_orden_id uuid, p_lote_id uuid)
  returns void
  language plpgsql
  set search_path to ''
as $$
declare
  v_numero text;
begin
  if not core.es_rol('GERENCIA_PRODUCCION', 'DIRECCION_TECNICA') then
    raise exception 'Asociar el lote del granel es de Gerencia de Producción.' using errcode = 'insufficient_privilege';
  end if;
  select numero into v_numero from gmp.ordenes_produccion where id = p_orden_id;
  if v_numero is null then
    raise exception 'La orden no existe.' using errcode = 'no_data_found';
  end if;
  if exists (select 1 from comercial.orden_consumos where orden_id = p_orden_id and tanda_numero is null) then
    raise exception 'La orden % ya descontó la materia prima: el lote del granel no cambia.', v_numero
      using errcode = 'restrict_violation';
  end if;
  perform set_config('gmp.asociando_lote', p_orden_id::text, true);
  update gmp.ordenes_produccion set lote_insumo_id = p_lote_id where id = p_orden_id;
  perform set_config('gmp.asociando_lote', '', true);
end;
$$;
revoke execute on function comercial.asociar_lote_orden(uuid, uuid) from public, anon;
grant execute on function comercial.asociar_lote_orden(uuid, uuid) to authenticated;
