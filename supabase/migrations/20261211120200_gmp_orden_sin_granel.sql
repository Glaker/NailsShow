-- ---------------------------------------------------------------------------
-- Propósito : Orden de un producto que no lleva granel. Pedido del
--             2026-12-11: una toalla es la toalla y la estampa; no hay
--             fórmula ni granel, se arma con sus materiales de
--             acondicionamiento. Al abrir la orden solo se podía elegir una
--             fórmula o un granel a envasar.
--             · La orden usa una fórmula «Armado» sin componentes (borrador).
--             · gmp.marcar_orden_sin_granel: con esa orden recién abierta,
--               deja PESADA, ELABORACION, MUESTREO_GRANEL y CC_GRANEL como
--               «no aplica», con el motivo. Así se cargan las tandas
--               (comercial.registrar_tanda exige el granel aprobado o «no
--               aplica») y descuentan toalla y estampa; el producto terminado
--               se controla y libera como siempre (CC_PT, DT).
--             · Solo si la fórmula no tiene ningún componente: una orden con
--               granel nunca saltea su control.
-- Reglas    : R.50.10.1 (el control del granel, cuando hay granel), RN-13.
-- Fecha     : 2026-12-11
-- ---------------------------------------------------------------------------

create function gmp.marcar_orden_sin_granel(p_orden_id uuid)
  returns void
  language plpgsql
  security definer
  set search_path to ''
as $$
declare
  v_orden  gmp.ordenes_produccion%rowtype;
  v_motivo text := 'Sin granel: el producto se arma con sus materiales de acondicionamiento.';
begin
  if not core.es_rol('GERENCIA_PRODUCCION', 'DIRECCION_TECNICA') then
    raise exception 'La orden sin granel la abre Gerencia de Producción o Dirección Técnica.'
      using errcode = 'insufficient_privilege';
  end if;
  select * into v_orden from gmp.ordenes_produccion where id = p_orden_id for update;
  if not found then
    raise exception 'La orden no existe.' using errcode = 'no_data_found';
  end if;
  if v_orden.estado <> 'ABIERTA' then
    raise exception 'La orden % ya no está abierta.', v_orden.numero using errcode = 'check_violation';
  end if;
  if exists (select 1 from gmp.formula_componentes c
              where c.formula_id = v_orden.formula_id and not c.anulado) then
    raise exception 'La orden % tiene fórmula con componentes: su granel se pesa, elabora y controla.', v_orden.numero
      using errcode = 'check_violation';
  end if;
  if exists (select 1 from gmp.op_etapas e where e.orden_id = p_orden_id
              and e.etapa in ('PESADA', 'ELABORACION', 'MUESTREO_GRANEL', 'CC_GRANEL')) then
    raise exception 'La orden % ya tiene etapas del granel registradas.', v_orden.numero
      using errcode = 'check_violation';
  end if;
  perform set_config('gmp.marcando_sin_granel', p_orden_id::text, true);
  insert into gmp.op_etapas (orden_id, etapa, datos, observaciones)
  select p_orden_id, e::gmp.etapa_orden_enum, jsonb_build_object('no_aplica', true, 'motivo', v_motivo), v_motivo
    from unnest(array['PESADA', 'ELABORACION', 'MUESTREO_GRANEL', 'CC_GRANEL']) e;
  perform set_config('gmp.marcando_sin_granel', '', true);
end;
$$;

comment on function gmp.marcar_orden_sin_granel(uuid) is
  '2026-12-11: orden de un producto sin granel (fórmula sin componentes): las etapas del granel quedan «no aplica».';
revoke execute on function gmp.marcar_orden_sin_granel(uuid) from public, anon;
grant execute on function gmp.marcar_orden_sin_granel(uuid) to authenticated;

-- La guarda de etapas (live 20261022170000) admite el CC_GRANEL «no aplica»
-- solo dentro de gmp.marcar_orden_sin_granel, para esa orden.
create or replace function gmp.fn_op_etapa()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_estado   gmp.estado_orden_enum;
  v_cc       boolean := new.etapa in ('CC_GRANEL', 'CC_PT');
  v_dictamen boolean;
  v_previa   gmp.op_etapas%rowtype;
  v_nombre   text;
begin
  select estado into v_estado from gmp.ordenes_produccion where id = new.orden_id;
  -- Terminada la orden, la DT todavía revisa: controla lo que falta y completa
  -- lo que no se registró, porque la liberación exige todo registrado y
  -- controlado (gmp.faltantes_liberacion). Liberada, rechazada o anulada, no.
  if v_estado not in ('ABIERTA', 'TERMINADA') then
    raise exception 'La orden está %: esa etapa ya no se registra.', lower(v_estado::text) using errcode = 'check_violation';
  end if;
  if v_cc and not core.es_rol('CONTROL_CALIDAD', 'DIRECCION_TECNICA')
     -- NUEVO (2026-12-11): orden sin granel, marcada por gmp.marcar_orden_sin_granel.
     and not (new.etapa = 'CC_GRANEL'
              and coalesce((new.datos ->> 'no_aplica')::boolean, false)
              and coalesce(current_setting('gmp.marcando_sin_granel', true), '') = new.orden_id::text) then
    raise exception 'El control de calidad lo registra Control de Calidad o Dirección Técnica.'
      using errcode = 'insufficient_privilege';
  end if;
  if new.etapa = 'REVISION' and not core.es_rol('DIRECCION_TECNICA', 'CONTROL_CALIDAD') then
    raise exception 'La revisión del batch record es de Dirección Técnica o Control de Calidad.'
      using errcode = 'insufficient_privilege';
  end if;

  if new.etapa = 'CC_GRANEL' and not coalesce((new.datos ->> 'no_aplica')::boolean, false) then
    v_dictamen := gmp.analisis_vigente(null, new.orden_id);
    if v_dictamen is null then
      raise exception 'El control del granel se registra con su registro de análisis R.50.10.1.'
        using errcode = 'check_violation';
    end if;
    if (new.datos ->> 'aprobado')::boolean is distinct from v_dictamen then
      raise exception 'El dictamen del granel tiene que ser el de su registro R.50.10.1.'
        using errcode = 'check_violation';
    end if;
  end if;

  if tg_op = 'INSERT' then
    -- Dos personas hicieron la misma etapa: vale la primera (pedido del
    -- 2026-10-14). El segundo intento se rechaza diciendo quién la registró.
    select * into v_previa from gmp.op_etapas where orden_id = new.orden_id and etapa = new.etapa;
    if found then
      select nombre_completo into v_nombre from core.v_nomina where id = v_previa.realizo_por;
      raise exception 'Esta etapa ya la registró % a las %: vale el primer registro.',
        coalesce(v_nombre, 'otra persona'),
        to_char(v_previa.realizo_en at time zone 'America/Argentina/Buenos_Aires', 'HH24:MI')
        using errcode = 'unique_violation';
    end if;
    if new.controlo_por is not null then
      raise exception 'Una etapa se registra primero y se controla después.' using errcode = 'check_violation';
    end if;
    new.realizo_por := core.usuario_actual();
    new.realizo_en := now();
    return new;
  end if;

  if old.controlo_por is not null then
    raise exception 'La etapa % ya está controlada: no se modifica.', lower(old.etapa::text)
      using errcode = 'restrict_violation';
  end if;
  if new.realizo_por is distinct from old.realizo_por or new.realizo_en is distinct from old.realizo_en
     or new.etapa is distinct from old.etapa or new.orden_id is distinct from old.orden_id then
    raise exception 'Quién realizó la etapa y cuándo no cambian.' using errcode = 'restrict_violation';
  end if;
  if new.controlo_por is not null then
    new.controlo_por := core.usuario_actual();
    new.controlo_en := now();
    if new.datos is distinct from old.datos or new.observaciones is distinct from old.observaciones then
      raise exception 'Al controlar no se cambian los datos: corregí primero y controlá después.'
        using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

-- Sin granel no hay materia prima que descontar: la orden puede ir en
-- unidades (live 20261125120100, una línea nueva).
CREATE OR REPLACE FUNCTION comercial.consumir_mp_orden(p_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_orden    gmp.ordenes_produccion%rowtype;
  mp         record;
  v_ficha    text;
  v_necesita numeric(16,4);
  v_consumo  uuid;
begin
  if not core.es_rol('GERENCIA_PRODUCCION') then
    raise exception 'Descontar insumos de una orden es de Gerencia de Producción.' using errcode = 'insufficient_privilege';
  end if;
  select * into v_orden from gmp.ordenes_produccion where id = p_id;
  -- NUEVO (2026-11-25): la cantidad teórica vigente, con la rectificación si la hay.
  v_orden.cantidad_teorica := gmp.teorica_vigente(p_id);
  if exists (select 1 from comercial.orden_consumos where orden_id = p_id and tanda_numero is null)
     or (select tercero_id from gmp.productos where id = v_orden.producto_id) is not null
     -- NUEVO (2026-12-11): fórmula sin componentes, el producto no lleva granel.
     or not exists (select 1 from gmp.formula_componentes c
                     where c.formula_id = v_orden.formula_id and not c.anulado) then
    return;
  end if;
  if lower(v_orden.unidad) not in ('kg', 'l') then
    raise exception 'La orden % está en «%»: para descontar la materia prima tiene que estar en kg o L.',
      v_orden.numero, v_orden.unidad using errcode = 'check_violation';
  end if;
  for mp in
    -- NUEVO (D-sustitucion-alcohol-op8-1): el insumo sustituido en la orden.
    select coalesce(s.insumo_reemplazo_id, c.insumo_id) as insumo_id,
           sum(c.masa_kg) as masa_kg, sum(c.volumen_l) as volumen_l,
           bool_or(c.masa_kg is null) as sin_masa, bool_or(c.volumen_l is null) as sin_volumen,
           i.nombre, i.unidad_medida
      from gmp.calcular_lote(v_orden.formula_id,
             p_volumen_l => case when lower(v_orden.unidad) = 'l' then v_orden.cantidad_teorica end,
             p_masa_kg   => case when lower(v_orden.unidad) = 'l' then null else v_orden.cantidad_teorica end) c
      left join gmp.orden_sustituciones s on s.orden_id = p_id and s.insumo_original_id = c.insumo_id
      join gmp.insumos_catalogo i on i.id = coalesce(s.insumo_reemplazo_id, c.insumo_id)
     group by 1, i.nombre, i.unidad_medida
  loop
    v_ficha := lower(coalesce(mp.unidad_medida, ''));
    if v_ficha not in ('g', 'kg', 'ml', 'l') then
      raise exception 'La ficha de % está en «%»: un componente de fórmula va en g, kg, ml o L.',
        mp.nombre, coalesce(mp.unidad_medida, 'ninguna unidad') using errcode = 'check_violation';
    end if;
    v_necesita := case
      when v_ficha in ('g', 'kg') and not mp.sin_masa then comercial.convertir_cantidad(mp.masa_kg, 'kg', v_ficha)
      when v_ficha in ('ml', 'l') and not mp.sin_volumen then comercial.convertir_cantidad(mp.volumen_l, 'l', v_ficha)
    end;
    if v_necesita is null then
      raise exception
        'Para descontar % hace falta su densidad: la ficha está en % y la fórmula lo da en %. '
        'Cargala en Densidades y volvé a intentar.',
        mp.nombre, coalesce(mp.unidad_medida, 'ninguna unidad'), case when mp.sin_masa then 'volumen' else 'masa' end
        using errcode = 'check_violation';
    end if;
    v_necesita := round(v_necesita, 4);
    continue when v_necesita <= 0;

    insert into comercial.orden_consumos (orden_id, insumo_id, unidad, cantidad)
    values (p_id, mp.insumo_id, mp.unidad_medida, v_necesita)
    returning id into v_consumo;
    perform comercial.descontar_insumo_orden(v_consumo,
      format('Orden %s, lote %s', v_orden.numero, v_orden.numero_lote));
  end loop;
end;
$function$;
