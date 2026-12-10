-- ---------------------------------------------------------------------------
-- Propósito : Envasar usa lo que ya llegó etiquetado (Stock › Etiquetados).
--             Naza, 2026-12-10: la OP-2026-0061 (Rosa traslúcido) envasó 150 y
--             los 17 envases ya etiquetados siguieron figurando; además se
--             gastaron 17 etiquetas que esos envases no necesitaban. El
--             desglose (20261030120000) se pensó como corrección a mano y
--             ninguna tanda lo descontaba.
--             · comercial.preetiquetados(producto): lo vigente con cantidad,
--               solo de insumos que el producto usa en su lista de materiales.
--             · registrar_tanda: después de los envases armados en planta,
--               usa lo preetiquetado; baja el desglose con un conteo nuevo
--               (con orden y tanda) y esas unidades no gastan etiqueta.
--             · materiales_por_unidades: p_cubierto_etiqueta (solo etiqueta).
--             · faltantes_tanda: el aviso cuenta igual que la carga.
--             · Corrección hacia atrás del desglose: lo envasado desde el
--               30/10 (fuera de lo cubierto por envases armados) se toma de lo
--               preetiquetado, como hará la carga desde hoy. Las etiquetas
--               gastadas de más no se tocan acá: se recuentan.
-- Reglas    : Invariante 1 (el desglose no se edita: conteo nuevo), RN-50,
--             D-insumos-etiquetados-1, D-materiales-o-1.
-- Fecha     : 2026-12-10
-- ---------------------------------------------------------------------------

create function comercial.preetiquetados(p_producto_id uuid)
  returns table (insumo_id uuid, cantidad integer)
  language sql stable set search_path to ''
as $$
  select v.insumo_id, v.cantidad
    from (select distinct on (e.insumo_id) e.insumo_id, e.cantidad
            from comercial.insumos_etiquetados e
           where e.producto_id = p_producto_id
           order by e.insumo_id, e.orden desc) v
   where v.cantidad > 0
     and exists (select 1 from gmp.materiales_acondicionamiento ma
                  where ma.producto_id = p_producto_id and ma.activo and ma.insumo_id = v.insumo_id);
$$;
comment on function comercial.preetiquetados(uuid) is
  'Insumos ya etiquetados para el producto (último conteo de Stock › Etiquetados, con cantidad) que el producto usa en su lista de materiales (20261210100000).';
revoke execute on function comercial.preetiquetados(uuid) from public, anon;
grant execute on function comercial.preetiquetados(uuid) to authenticated;

drop function comercial.materiales_por_unidades(uuid, numeric, numeric);
CREATE OR REPLACE FUNCTION comercial.materiales_por_unidades(p_producto_id uuid, p_unidades numeric, p_cubierto numeric DEFAULT 0, p_cubierto_etiqueta numeric DEFAULT 0)
 RETURNS TABLE(insumo_id uuid, cantidad numeric, alternativa text)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  g       record;
  o       record;
  v_resto numeric;
  v_toma  numeric;
begin
  -- Sin grupo: como siempre.
  return query
    select ma.insumo_id,
           (p_unidades - case when ma.rol in ('ENVASE', 'ETIQUETA') then p_cubierto else 0 end
                       - case when ma.rol = 'ETIQUETA' then p_cubierto_etiqueta else 0 end)
             * ma.cantidad_por_unidad / (1 - ma.merma),
           null::text
      from gmp.materiales_acondicionamiento ma
     where ma.producto_id = p_producto_id and ma.activo and ma.alternativa_grupo is null;

  for g in
    select ma.alternativa_grupo as grupo,
           bool_or(ma.rol in ('ENVASE', 'ETIQUETA')) as cubre,
           bool_or(ma.rol = 'ETIQUETA') as es_etiqueta,
           min(ma.alternativa_opcion) as primera
      from gmp.materiales_acondicionamiento ma
     where ma.producto_id = p_producto_id and ma.activo and ma.alternativa_grupo is not null
     group by 1
  loop
    v_resto := p_unidades - case when g.cubre then p_cubierto else 0 end
                         - case when g.es_etiqueta then p_cubierto_etiqueta else 0 end;
    continue when v_resto <= 0;

    for o in
      select ma.alternativa_opcion as opcion,
             min(floor(coalesce(st.disponible, 0)
                       / nullif(ma.cantidad_por_unidad / (1 - ma.merma), 0))) as capacidad
        from gmp.materiales_acondicionamiento ma
        left join lateral (
          select sum(s.saldo) as disponible
            from comercial.articulos a
            join comercial.v_saldos_stock s on s.articulo_id = a.id and s.saldo > 0
            join gmp.lotes_insumo l on l.id = s.lote_insumo_id and l.tercero_id is null
           where a.insumo_id = ma.insumo_id and gmp.lote_consumible(s.lote_insumo_id)
        ) st on true
       where ma.producto_id = p_producto_id and ma.activo and ma.alternativa_grupo = g.grupo
       group by 1
       order by 1
    loop
      exit when v_resto <= 0;
      v_toma := least(v_resto, greatest(coalesce(o.capacidad, 0), 0));
      continue when v_toma <= 0;
      return query
        select ma.insumo_id, v_toma * ma.cantidad_por_unidad / (1 - ma.merma), null::text
          from gmp.materiales_acondicionamiento ma
         where ma.producto_id = p_producto_id and ma.activo
           and ma.alternativa_grupo = g.grupo and ma.alternativa_opcion = o.opcion;
      v_resto := v_resto - v_toma;
    end loop;

    -- Lo que ninguna opción cubre se le pide a la preferida, con las otras en el aviso.
    if v_resto > 0 then
      return query
        select ma.insumo_id, v_resto * ma.cantidad_por_unidad / (1 - ma.merma),
               (select string_agg(x.txt, ' o ' order by x.opcion)
                  from (select m2.alternativa_opcion as opcion,
                               string_agg(i2.nombre, ' + ' order by i2.nombre) as txt
                          from gmp.materiales_acondicionamiento m2
                          join gmp.insumos_catalogo i2 on i2.id = m2.insumo_id
                         where m2.producto_id = p_producto_id and m2.activo
                           and m2.alternativa_grupo = g.grupo and m2.alternativa_opcion <> g.primera
                         group by 1) x)
          from gmp.materiales_acondicionamiento ma
         where ma.producto_id = p_producto_id and ma.activo
           and ma.alternativa_grupo = g.grupo and ma.alternativa_opcion = g.primera;
    end if;
  end loop;
end;
$function$;
revoke execute on function comercial.materiales_por_unidades(uuid, numeric, numeric, numeric) from public, anon;
grant execute on function comercial.materiales_por_unidades(uuid, numeric, numeric, numeric) to authenticated;

CREATE OR REPLACE FUNCTION comercial.registrar_tanda(p_orden_id uuid, p_fecha date, p_reparto jsonb, p_observaciones text DEFAULT NULL::text, p_finaliza boolean DEFAULT false, p_cantidad_obtenida numeric DEFAULT NULL::numeric)
 RETURNS integer
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_orden    gmp.ordenes_produccion%rowtype;
  v_numero   integer;
  v_total    integer;
  v_tercero  boolean;
  v_pedido   uuid;
  v_motivo   text;
  v_consumo  uuid;
  v_falta    numeric(14,4);
  rp         record;
  et         record;
  m          record;
  pe         record;
  v_resto    integer;
  v_toma     integer;
  v_preetiq  jsonb := '{}';
begin
  if not core.es_rol('GERENCIA_PRODUCCION') then
    raise exception 'Lo que salió de la orden lo carga Gerencia de Producción.' using errcode = 'insufficient_privilege';
  end if;
  select * into v_orden from gmp.ordenes_produccion where id = p_orden_id for update;
  if not found then
    raise exception 'La orden no existe.' using errcode = 'check_violation';
  end if;
  -- NUEVO (D-liberar-antes-1): también liberada, mientras no se cerró el envasado.
  if not (v_orden.estado = 'ABIERTA'
          or (v_orden.estado = 'LIBERADA' and v_orden.terminada_en is null)) then
    raise exception 'La orden % está %: no se le cargan más tandas.', v_orden.numero,
      case when v_orden.terminada_en is not null then 'con el envasado cerrado' else lower(v_orden.estado::text) end
      using errcode = 'check_violation';
  end if;
  if not exists (select 1 from gmp.op_etapas where orden_id = p_orden_id and etapa = 'CC_GRANEL'
                   and (coalesce((datos ->> 'aprobado')::boolean, false)
                        or coalesce((datos ->> 'no_aplica')::boolean, false))) then
    raise exception 'El granel de la orden % todavía no está aprobado por Calidad (R.50.10.1).', v_orden.numero
      using errcode = 'check_violation';
  end if;
  if exists (select 1 from comercial.pedido_ordenes po
              where po.orden_id = p_orden_id
                and exists (select 1 from comercial.pedido_consumos c where c.pedido_id = po.pedido_id)) then
    raise exception 'El pedido de la orden % ya se terminó con lo producido: no se le cargan tandas.', v_orden.numero
      using errcode = 'check_violation';
  end if;
  -- comercial.hoy(): la fecha de Buenos Aires, no la UTC.
  if p_fecha is null or p_fecha < v_orden.jornada or p_fecha > comercial.hoy() then
    raise exception 'La fecha del envasado va desde la elaboración (%) hasta hoy.', to_char(v_orden.jornada, 'DD/MM/YYYY')
      using errcode = 'check_violation';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p_reparto, '[]')) x
              where coalesce((x ->> 'unidades')::integer, 0) < 0) then
    raise exception 'Las unidades no pueden ser negativas.' using errcode = 'check_violation';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p_reparto, '[]')) x
              where not gmp.son_hermanos(v_orden.producto_id, (x ->> 'producto_id')::uuid)) then
    raise exception 'Hay un producto que no es hermano del de la orden %: cargalo en «Productos hermanos».',
      v_orden.numero using errcode = 'check_violation';
  end if;
  select coalesce(sum((x ->> 'unidades')::integer), 0) into v_total
    from jsonb_array_elements(coalesce(p_reparto, '[]')) x;
  if v_total = 0 and not p_finaliza then
    raise exception 'Cargá cuántas unidades salieron.' using errcode = 'check_violation';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('orden|' || p_orden_id::text, 0));
  perform set_config('gmp.registrando_tanda', p_orden_id::text, true);
  v_tercero := (select tercero_id from gmp.productos where id = v_orden.producto_id) is not null;

  if v_total > 0 then
    select coalesce(max(numero), 0) + 1 into v_numero from gmp.orden_tandas where orden_id = p_orden_id;
    v_motivo := format('Orden %s, lote %s, tanda %s', v_orden.numero, v_orden.numero_lote, v_numero);

    insert into gmp.orden_tandas (orden_id, numero, fecha, producto_id, unidades, observaciones)
    select p_orden_id, v_numero, p_fecha, (x ->> 'producto_id')::uuid, sum((x ->> 'unidades')::integer),
           nullif(btrim(coalesce(p_observaciones, '')), '')
      from jsonb_array_elements(p_reparto) x
     where (x ->> 'unidades')::integer > 0
     group by 1, 2, 3, 4;

    if not v_tercero then
      -- La materia prima del granel, con la primera tanda.
      perform comercial.consumir_mp_orden(p_orden_id);

      -- Envases etiquetados primero (cubren envase y etiqueta).
      for rp in select producto_id, unidades from gmp.orden_tandas where orden_id = p_orden_id and numero = v_numero
      loop
        perform pg_advisory_xact_lock(hashtextextended('etiquetado|' || rp.producto_id::text, 0));
        v_falta := rp.unidades;
        for et in
          select s.etiquetado_id, s.saldo from comercial.v_etiquetados_saldo s
           where s.producto_id = rp.producto_id and s.saldo > 0
           order by s.fecha, s.registrado_en
        loop
          exit when v_falta <= 0;
          insert into comercial.tanda_etiquetados (orden_id, tanda_numero, etiquetado_id, producto_id, cantidad)
          values (p_orden_id, v_numero, et.etiquetado_id, rp.producto_id, least(v_falta, et.saldo));
          v_falta := v_falta - least(v_falta, et.saldo);
        end loop;

        -- NUEVO (2026-12-10): después, lo que llegó ya etiquetado para este
        -- producto (Stock › Etiquetados). Baja el desglose con un conteo nuevo y
        -- esas unidades no gastan etiqueta. Cada unidad lleva una sola etiqueta:
        -- con envase y tapa etiquetados, cubre el mayor de los dos.
        v_resto := greatest(v_falta, 0)::integer;
        for pe in select * from comercial.preetiquetados(rp.producto_id) loop
          v_toma := least(v_resto, pe.cantidad);
          continue when v_toma <= 0;
          insert into comercial.insumos_etiquetados (insumo_id, producto_id, cantidad, observacion)
          values (pe.insumo_id, rp.producto_id, pe.cantidad - v_toma,
                  format('Usados %s en la orden %s, tanda %s.', v_toma, v_orden.numero, v_numero));
          v_preetiq := jsonb_set(v_preetiq, array[rp.producto_id::text],
            to_jsonb(greatest(coalesce((v_preetiq ->> rp.producto_id::text)::integer, 0), v_toma)));
        end loop;
      end loop;

      -- El resto de la lista de materiales, sumado por insumo entre productos.
      for m in
        -- NUEVO (D-materiales-o-1): la lista de materiales la arma
        -- comercial.materiales_por_unidades, que elige la opción de cada grupo «o».
        select mu.insumo_id, i.unidad_medida,
               case when upper(coalesce(i.unidad_medida, '')) in ('UNIDAD', 'U', 'UN')
                    then ceil(sum(mu.cantidad))
                    else round(sum(mu.cantidad), 4)
               end as necesario
          from gmp.orden_tandas t
          left join lateral (select sum(x.cantidad) as cubierto from comercial.tanda_etiquetados x
                              where x.orden_id = t.orden_id and x.tanda_numero = t.numero
                                and x.producto_id = t.producto_id) te on true
          cross join lateral comercial.materiales_por_unidades(t.producto_id, t.unidades, coalesce(te.cubierto, 0),
                                                         coalesce((v_preetiq ->> t.producto_id::text)::numeric, 0)) mu
          join gmp.insumos_catalogo i on i.id = mu.insumo_id
         where t.orden_id = p_orden_id and t.numero = v_numero
         group by mu.insumo_id, i.unidad_medida
      loop
        continue when m.necesario <= 0;
        if m.unidad_medida is null then
          raise exception 'Un material de la lista no tiene unidad de medida en el catálogo.' using errcode = 'check_violation';
        end if;
        insert into comercial.orden_consumos (orden_id, tanda_numero, insumo_id, unidad, cantidad)
        values (p_orden_id, v_numero, m.insumo_id, m.unidad_medida, m.necesario)
        returning id into v_consumo;
        perform comercial.descontar_insumo_orden(v_consumo, v_motivo);
      end loop;
    end if;

    -- Al stock de fábrica, con el lote de la orden (retenido hasta liberar).
    perform set_config('comercial.terminando_orden', p_orden_id::text, true);
    for rp in select producto_id, unidades from gmp.orden_tandas where orden_id = p_orden_id and numero = v_numero
    loop
      select case when count(*) = 1 then (array_agg(p.id))[1] end into v_pedido
        from comercial.pedido_ordenes po
        join comercial.pedidos p on p.id = po.pedido_id
       where po.orden_id = p_orden_id and p.tercero_id is null and p.eliminado_en is null
         and exists (select 1 from comercial.pedido_renglones r
                      where r.pedido_id = p.id and r.producto_id = rp.producto_id and not r.anulado);
      insert into comercial.movimientos_pt (producto_id, deposito_id, tipo, cantidad, motivo, documento_tipo, documento_id, orden_id)
      values (rp.producto_id, (select id from gmp.depositos where numero = 'PTF'), 'ENTRADA_PRODUCCION', rp.unidades,
              format('Producción de la orden %s, lote %s, tanda %s', v_orden.numero, v_orden.numero_lote, v_numero),
              case when v_pedido is null then 'ORDEN' else 'PEDIDO' end, coalesce(v_pedido, p_orden_id), p_orden_id);
    end loop;
    perform set_config('comercial.terminando_orden', '', true);
  end if;

  perform set_config('gmp.registrando_tanda', '', true);

  if p_finaliza then
    if p_cantidad_obtenida is null or p_cantidad_obtenida < 0 then
      raise exception 'Para terminar la orden, cargá la cantidad de granel obtenida.' using errcode = 'check_violation';
    end if;
    if v_orden.estado = 'LIBERADA' then
      -- NUEVO (D-liberar-antes-1): ya liberada, cerrar es dejar lo obtenido;
      -- el estado no cambia y lo envasado ya entró por tandas.
      perform set_config('gmp.cerrando_envasado', p_orden_id::text, true);
      update gmp.ordenes_produccion
         set cantidad_obtenida = p_cantidad_obtenida,
             unidades_obtenidas = (select coalesce(sum(unidades), 0)::integer
                                     from gmp.orden_tandas where orden_id = p_orden_id)
       where id = p_orden_id;
      perform set_config('gmp.cerrando_envasado', '', true);
    else
      perform comercial.terminar_orden(p_orden_id, p_cantidad_obtenida,
        (select coalesce(sum(unidades), 0)::integer from gmp.orden_tandas where orden_id = p_orden_id));
    end if;
  end if;
  return v_numero;
end;
$function$;

CREATE OR REPLACE FUNCTION comercial.faltantes_tanda(p_orden_id uuid, p_reparto jsonb)
 RETURNS TABLE(insumo_id uuid, codigo text, insumo text, unidad text, necesita numeric, disponible numeric, sin_aprobar numeric, falta numeric, nota text)
 LANGUAGE plpgsql
 STABLE
 SET search_path TO ''
AS $function$
declare
  v_orden gmp.ordenes_produccion%rowtype;
  v_mp    jsonb := '[]';
begin
  select * into v_orden from gmp.ordenes_produccion where id = p_orden_id;
  -- NUEVO (2026-11-25): la cantidad teórica vigente, con la rectificación si la hay.
  v_orden.cantidad_teorica := gmp.teorica_vigente(p_orden_id);
  if not found then
    return;
  end if;
  -- El tercerizado envasa con material del cliente: no es este circuito.
  if (select tercero_id from gmp.productos where id = v_orden.producto_id) is not null then
    return;
  end if;

  -- La materia prima va con la primera tanda: solo si todavía no se descontó.
  -- Se calcula aparte porque gmp.calcular_lote falla sin fórmula.
  if not exists (select 1 from comercial.orden_consumos c
                  where c.orden_id = p_orden_id and c.tanda_numero is null)
     and exists (select 1 from jsonb_array_elements(coalesce(p_reparto, '[]')) x
                  where coalesce((x ->> 'unidades')::integer, 0) > 0)
     and lower(v_orden.unidad) in ('kg', 'l') then
    select coalesce(jsonb_agg(jsonb_build_object('insumo_id', q.insumo_id, 'cantidad', q.cantidad)), '[]')
      into v_mp
      -- NUEVO (D-sustitucion-alcohol-op8-1): el insumo sustituido en la orden.
      from (select i.id as insumo_id,
                   round(case
                     when lower(coalesce(i.unidad_medida, '')) in ('g', 'kg') and not bool_or(c.masa_kg is null)
                       then comercial.convertir_cantidad(sum(c.masa_kg), 'kg', lower(i.unidad_medida))
                     when lower(coalesce(i.unidad_medida, '')) in ('ml', 'l') and not bool_or(c.volumen_l is null)
                       then comercial.convertir_cantidad(sum(c.volumen_l), 'l', lower(i.unidad_medida))
                   end, 4) as cantidad
              from gmp.calcular_lote(v_orden.formula_id,
                     p_volumen_l => case when lower(v_orden.unidad) = 'l' then v_orden.cantidad_teorica end,
                     p_masa_kg   => case when lower(v_orden.unidad) = 'l' then null else v_orden.cantidad_teorica end) c
              left join gmp.orden_sustituciones s on s.orden_id = p_orden_id and s.insumo_original_id = c.insumo_id
              join gmp.insumos_catalogo i on i.id = coalesce(s.insumo_reemplazo_id, c.insumo_id)
             group by i.id, i.unidad_medida) q;
  end if;

  return query
  with reparto as (
    select (x ->> 'producto_id')::uuid as producto_id, sum((x ->> 'unidades')::integer) as unidades
      from jsonb_array_elements(coalesce(p_reparto, '[]')) x
     where coalesce((x ->> 'unidades')::integer, 0) > 0
     group by 1
  ),
  etiquetado as (
    select r.producto_id,
           least(r.unidades, coalesce((select sum(s.saldo) from comercial.v_etiquetados_saldo s
                                        where s.producto_id = r.producto_id and s.saldo > 0), 0)) as cubierto
      from reparto r
  ),
  -- NUEVO (2026-12-10): lo que llegó ya etiquetado no gasta etiqueta (como registrar_tanda).
  preetiquetado as (
    select e.producto_id,
           least(r.unidades - e.cubierto,
                 coalesce((select max(p.cantidad) from comercial.preetiquetados(e.producto_id) p), 0)) as cubierto_etiqueta
      from etiquetado e join reparto r on r.producto_id = e.producto_id
  ),
  -- NUEVO (D-materiales-o-1): la misma elección de opción que la carga.
  materiales as (
    select mu.insumo_id,
           case when upper(coalesce(i.unidad_medida, '')) in ('UNIDAD', 'U', 'UN')
                then ceil(sum(mu.cantidad))
                else round(sum(mu.cantidad), 4)
           end as cantidad,
           string_agg(distinct 'o en su lugar: ' || mu.alternativa, '; ') as nota
      from reparto r
      left join etiquetado e on e.producto_id = r.producto_id
      left join preetiquetado pe on pe.producto_id = r.producto_id
      cross join lateral comercial.materiales_por_unidades(r.producto_id, r.unidades, coalesce(e.cubierto, 0),
                                                           greatest(coalesce(pe.cubierto_etiqueta, 0), 0)) mu
      join gmp.insumos_catalogo i on i.id = mu.insumo_id
     group by mu.insumo_id, i.unidad_medida
  ),
  mp as (
    select (x ->> 'insumo_id')::uuid as insumo_id, (x ->> 'cantidad')::numeric as cantidad
      from jsonb_array_elements(v_mp) x
  ),
  necesidad as (
    select n.insumo_id, sum(n.cantidad) as cantidad,
           string_agg(n.nota, '; ') as nota
      from (select m.insumo_id, m.cantidad, m.nota from materiales m where m.cantidad > 0
            union all
            select p.insumo_id, p.cantidad,
                   case when p.cantidad is null
                        then 'Falta la densidad para pasar la fórmula a la unidad de la ficha.' end
              from mp p
             where p.cantidad is null or p.cantidad > 0) n
     group by n.insumo_id
  ),
  stock as (
    select a.insumo_id,
           -- NUEVO (2026-11-26): cada lote en la unidad de la ficha.
           coalesce(sum(comercial.convertir_cantidad(s.saldo, l.unidad, (select ic.unidad_medida from gmp.insumos_catalogo ic where ic.id = a.insumo_id), comercial.densidad_insumo(a.insumo_id))) filter (where gmp.lote_consumible(s.lote_insumo_id)), 0) as disponible,
           coalesce(sum(comercial.convertir_cantidad(s.saldo, l.unidad, (select ic.unidad_medida from gmp.insumos_catalogo ic where ic.id = a.insumo_id), comercial.densidad_insumo(a.insumo_id))) filter (where not gmp.lote_consumible(s.lote_insumo_id)), 0) as sin_aprobar
      from comercial.articulos a
      join comercial.v_saldos_stock s on s.articulo_id = a.id and s.saldo > 0
      join gmp.lotes_insumo l on l.id = s.lote_insumo_id and l.tercero_id is null
     where a.insumo_id in (select n.insumo_id from necesidad n)
     group by a.insumo_id
  )
  select n.insumo_id, i.codigo_interno, i.nombre, i.unidad_medida,
         n.cantidad, coalesce(st.disponible, 0), coalesce(st.sin_aprobar, 0),
         greatest(coalesce(n.cantidad, 0) - coalesce(st.disponible, 0), 0),
         n.nota
    from necesidad n
    join gmp.insumos_catalogo i on i.id = n.insumo_id
    left join stock st on st.insumo_id = n.insumo_id
   order by greatest(coalesce(n.cantidad, 0) - coalesce(st.disponible, 0), 0) desc, i.nombre;
end;
$function$;

-- Corrección hacia atrás, a nombre de Dirección Técnica.
do $$
declare
  v_dt uuid;
  r    record;
begin
  select id into v_dt from core.usuarios where email = 'salta.agustin@gmail.com' and rol = 'DIRECCION_TECNICA' and activo;
  if v_dt is null then
    return;  -- base sin la cuenta de DT (pruebas): no hay qué corregir
  end if;
  perform set_config('request.jwt.claims',
    json_build_object('usuario_id', v_dt::text, 'rol', 'DIRECCION_TECNICA',
                      'roles', json_build_array('DIRECCION_TECNICA'))::text, true);
  for r in
    with vig as (
      select distinct on (e.insumo_id, e.producto_id) e.insumo_id, e.producto_id, e.cantidad, e.registrado_en
        from comercial.insumos_etiquetados e
       order by e.insumo_id, e.producto_id, e.orden desc
    )
    select v.insumo_id, v.producto_id, v.cantidad,
           least(v.cantidad, coalesce(sum(t.unidades - coalesce(te.cubierto, 0)), 0))::integer as usados,
           min(t.fecha) as desde, max(t.fecha) as hasta
      from vig v
      join gmp.orden_tandas t on t.producto_id = v.producto_id
                             and t.fecha >= (v.registrado_en at time zone 'America/Argentina/Buenos_Aires')::date
      left join lateral (select sum(x.cantidad) as cubierto from comercial.tanda_etiquetados x
                          where x.orden_id = t.orden_id and x.tanda_numero = t.numero
                            and x.producto_id = t.producto_id) te on true
     where v.cantidad > 0
       and exists (select 1 from gmp.materiales_acondicionamiento ma
                    where ma.producto_id = v.producto_id and ma.activo and ma.insumo_id = v.insumo_id)
     group by v.insumo_id, v.producto_id, v.cantidad
  loop
    continue when r.usados <= 0;
    insert into comercial.insumos_etiquetados (insumo_id, producto_id, cantidad, observacion, registrado_por)
    values (r.insumo_id, r.producto_id, r.cantidad - r.usados,
            format('Corrección: %s usados en tandas del %s al %s que no los descontaron (20261210100000).',
                   r.usados, to_char(r.desde, 'DD/MM'), to_char(r.hasta, 'DD/MM')), v_dt);
  end loop;
end;
$$;
