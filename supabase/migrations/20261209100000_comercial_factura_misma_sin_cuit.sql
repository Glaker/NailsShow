-- ---------------------------------------------------------------------------
-- Propósito : «Esta factura ya está cargada» con un PDF modificado (Beautysis,
--             X 00100-00005874, 2026-12-09). cargar_factura_x (con pedido) no
--             guardaba el CUIT del emisor ni el tipo, y factura_ya_cargada y
--             actualizar_factura_venta comparaban por CUIT: la pantalla no la
--             veía repetida, no ofrecía «Actualizar» y la carga la rechazaba
--             por número. Cinco facturas con pedido quedaron sin CUIT.
--             · comercial.factura_vigente_igual: el único criterio de «misma
--               factura» (mismo PDF, o mismo tipo y número con el mismo CUIT o
--               con el CUIT vacío de un lado). Lo usan la pantalla, las dos
--               cargas, actualizar y el trigger: no pueden volver a diferir.
--             · cargar_factura_x guarda tipo y CUIT del emisor.
--             Las facturas no se tocan (trg_facturas_x_inmutable).
-- Reglas    : Invariantes 1 y 8, RN-54. D-factura-x-1 / D-factura-x-2.
-- Fecha     : 2026-12-09
-- ---------------------------------------------------------------------------

create function comercial.factura_vigente_igual(p_pdf_sha256 text, p_tipo text, p_emisor_cuit text, p_numero text)
  returns uuid
  language sql
  stable
  set search_path to ''
as $$
  select f.id
    from comercial.facturas_x f
   where f.anulada_en is null
     and ((p_pdf_sha256 is not null and f.pdf_sha256 = p_pdf_sha256)
          or (f.tipo = upper(coalesce(nullif(btrim(p_tipo), ''), 'X'))
              and f.numero_normalizado = comercial.numero_comprobante_normalizado(p_numero)
              and (f.emisor_cuit = coalesce(btrim(p_emisor_cuit), '')
                   or f.emisor_cuit = ''
                   or coalesce(btrim(p_emisor_cuit), '') = '')))
   order by f.cargada_en
   limit 1;
$$;
comment on function comercial.factura_vigente_igual(text, text, text, text) is
  'La factura vigente que es «la misma»: mismo PDF, o mismo tipo y número con CUIT igual o vacío. Único criterio de repetida (20261209100000).';
revoke execute on function comercial.factura_vigente_igual(text, text, text, text) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION comercial.fn_factura_no_repetida()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare
  v_ya record;
begin
  -- Dos cargas a la vez del mismo comprobante o PDF: la segunda espera a la
  -- primera y después la ve (cada consulta toma una foto nueva).
  perform pg_advisory_xact_lock(hashtextextended(
    'factura|' || coalesce(new.tipo, '') || '|'  -- NUEVO (2026-12-09): sin el CUIT, que puede faltar
    || comercial.numero_comprobante_normalizado(new.numero), 0));
  if new.pdf_sha256 is not null then
    perform pg_advisory_xact_lock(hashtextextended('factura-pdf|' || new.pdf_sha256, 0));
  end if;
  select f.tipo, f.numero, f.cargada_en, u.nombre_completo as quien
    into v_ya
    from comercial.facturas_x f
    left join core.usuarios u on u.id = f.cargada_por
   -- NUEVO (2026-12-09): criterio único en factura_vigente_igual.
   where f.id = comercial.factura_vigente_igual(new.pdf_sha256, new.tipo, new.emisor_cuit, new.numero);
  if found then
    raise exception 'Esta factura ya está cargada: % %, por % el %. No se descontó nada.',
      v_ya.tipo, v_ya.numero, coalesce(v_ya.quien, 'otra persona'),
      to_char(v_ya.cargada_en at time zone 'America/Argentina/Buenos_Aires', 'DD/MM/YYYY HH24:MI')
      using errcode = 'unique_violation';
  end if;
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION comercial.factura_ya_cargada(p_pdf_sha256 text, p_tipo text, p_emisor_cuit text, p_numero text)
 RETURNS TABLE(tipo text, numero text, cargada_en timestamp with time zone, cargada_por text, pdf_igual boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select f.tipo, f.numero, f.cargada_en, u.nombre_completo, f.pdf_sha256 = p_pdf_sha256
    from comercial.facturas_x f
    left join core.usuarios u on u.id = f.cargada_por
   where core.es_rol('DESPACHO', 'VENTAS', 'ADMINISTRACION', 'GERENCIA_PRODUCCION')
     -- NUEVO (2026-12-09): criterio único en factura_vigente_igual.
     and f.id = comercial.factura_vigente_igual(p_pdf_sha256, p_tipo, p_emisor_cuit, p_numero);
$function$;

CREATE OR REPLACE FUNCTION comercial.cargar_factura_venta(p_factura jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_dep      uuid;
  v_factura  uuid;
  v_numero   text := nullif(btrim(p_factura ->> 'numero'), '');
  v_tipo     text := upper(coalesce(nullif(btrim(p_factura ->> 'tipo'), ''), 'X'));
  v_emisor   text := coalesce(btrim(p_factura ->> 'emisor_cuit'), '');
  v_canal    text := upper(btrim(p_factura ->> 'canal'));
  v_motivo   text;
  r          record;
  v_ok       numeric;
  v_hay      numeric;
  v_negativos jsonb;
  v_sin_catalogo text;
begin
  if not core.es_rol('DESPACHO', 'VENTAS', 'ADMINISTRACION', 'GERENCIA_PRODUCCION') then
    raise exception 'Cargar una factura de venta es de Despacho, Ventas, Administración o Gerencia de Producción.'
      using errcode = 'insufficient_privilege';
  end if;
  if v_numero is null then
    raise exception 'Falta el número de la factura.' using errcode = 'check_violation';
  end if;
  if v_canal is null or v_canal not in ('EDUCADORES', 'MINORISTA') then
    raise exception 'Sin pedido, la factura es de Educadores o Minorista; la mayorista va con su pedido.'
      using errcode = 'check_violation';
  end if;
  -- NUEVO (2026-12-09): criterio único en factura_vigente_igual.
  if comercial.factura_vigente_igual(null, v_tipo, v_emisor, v_numero) is not null then
    raise exception 'La factura % % ya está cargada. Si la modificaste, usá «Actualizar la factura cargada».', v_tipo, v_numero
      using errcode = 'unique_violation';
  end if;
  if jsonb_array_length(coalesce(p_factura -> 'renglones', '[]'::jsonb)) = 0 then
    raise exception 'La factura no tiene renglones.' using errcode = 'check_violation';
  end if;

  -- Educadores y Minorista salen de Berna (pedido del 2026-11-18).
  select id into v_dep from gmp.depositos where numero = 'BER' and activo;
  if v_dep is null then
    raise exception 'No existe el depósito de Berna (BER).';
  end if;
  v_motivo := format('Factura %s %s — %s, %s', v_tipo, v_numero, initcap(v_canal),
                     coalesce(nullif(btrim(p_factura ->> 'cliente'), ''), 'sin cliente'));

  -- NUEVO (2026-11-25): la huella del PDF.
  insert into comercial.facturas_x (pdf_sha256, numero, fecha, pedido_id, deposito_id, cliente, total, tipo, emisor_cuit, canal)
  values (nullif(p_factura ->> 'pdf_sha256', ''), v_numero, coalesce((p_factura ->> 'fecha')::date, current_date), null, v_dep,
          nullif(btrim(p_factura ->> 'cliente'), ''), (p_factura ->> 'total')::numeric, v_tipo, v_emisor, v_canal)
  returning id into v_factura;

  insert into comercial.facturas_x_renglones
    (factura_id, orden, codigo, producto_id, descripcion, cantidad, precio_unitario, bonificacion_pct, subtotal)
  select v_factura, x.ord::integer, btrim(x.e ->> 'codigo'),
         (select p.id from gmp.productos p
           where replace(upper(p.codigo_interno), ' ', '') = replace(upper(x.e ->> 'codigo'), ' ', '')
             and p.tercero_id is null
           limit 1),
         x.e ->> 'descripcion', (x.e ->> 'cantidad')::numeric, (x.e ->> 'precio_unitario')::numeric,
         (x.e ->> 'bonificacion_pct')::numeric, (x.e ->> 'subtotal')::numeric
    from jsonb_array_elements(p_factura -> 'renglones') with ordinality as x(e, ord);

  select string_agg(distinct codigo, ', ') into v_sin_catalogo
    from comercial.facturas_x_renglones where factura_id = v_factura and producto_id is null;

  -- Sale todo lo facturado: primero de lotes despachables (RN-51, el criterio
  -- de asignar_lotes_pt, con su lock); lo que no alcanza, sin lote y marcado.
  for r in
    select producto_id, sum(cantidad) as cantidad
      from comercial.facturas_x_renglones
     where factura_id = v_factura and producto_id is not null and cantidad > 0
     group by producto_id
     order by producto_id
  loop
    perform pg_advisory_xact_lock(hashtextextended('pt|' || v_dep::text || '|' || r.producto_id::text, 0));
    select coalesce(sum(s), 0) into v_ok
      from (select sum(m.cantidad) s, m.orden_id
              from comercial.movimientos_pt m
             where m.deposito_id = v_dep and m.producto_id = r.producto_id
             group by m.orden_id
            having sum(m.cantidad) > 0) g
     where g.orden_id is null or gmp.lote_despachable(g.orden_id);
    v_hay := least(r.cantidad, v_ok);
    if v_hay > 0 then
      insert into comercial.movimientos_pt
        (producto_id, deposito_id, tipo, cantidad, motivo, documento_tipo, documento_id)
      values (r.producto_id, v_dep, 'SALIDA_VENTA', -v_hay, v_motivo, 'FACTURA_X', v_factura);
    end if;
    if r.cantidad > v_hay then
      perform set_config('comercial.lote_pt_asignado', '1', true);
      insert into comercial.movimientos_pt
        (producto_id, deposito_id, tipo, cantidad, motivo, documento_tipo, documento_id)
      values (r.producto_id, v_dep, 'SALIDA_VENTA', -(r.cantidad - v_hay),
              v_motivo || ': sin stock en el sistema, queda para contar', 'FACTURA_X', v_factura);
      perform set_config('comercial.lote_pt_asignado', '', true);
    end if;
  end loop;

  select jsonb_agg(jsonb_build_object('producto_id', s.producto_id, 'codigo', p.codigo_interno,
                                      'producto', p.nombre, 'saldo', s.saldo) order by p.codigo_interno)
    into v_negativos
    from (select m.producto_id, sum(m.cantidad) as saldo
            from comercial.movimientos_pt m
           where m.deposito_id = v_dep
             and m.producto_id in (select producto_id from comercial.facturas_x_renglones
                                    where factura_id = v_factura and producto_id is not null)
           group by m.producto_id
          having sum(m.cantidad) < 0) s
    join gmp.productos p on p.id = s.producto_id;

  return jsonb_build_object('factura_id', v_factura, 'deposito_id', v_dep,
                            'negativos', coalesce(v_negativos, '[]'::jsonb),
                            'sin_catalogo', v_sin_catalogo);
end;
$function$;

CREATE OR REPLACE FUNCTION comercial.cargar_factura_x(p_pedido_id uuid, p_factura jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_pedido   comercial.pedidos%rowtype;
  v_dep      uuid;
  v_factura  uuid;
  v_despacho uuid;
  v_numero   text := nullif(btrim(p_factura ->> 'numero'), '');
  -- NUEVO (2026-12-09): tipo y CUIT del emisor, como cargar_factura_venta.
  v_tipo     text := upper(coalesce(nullif(btrim(p_factura ->> 'tipo'), ''), 'X'));
  v_emisor   text := coalesce(btrim(p_factura ->> 'emisor_cuit'), '');
  v_motivo   text;
  r          record;
  res        record;
  v_dif      numeric;
  v_ok       numeric;
  v_hay      numeric;
  v_rest     numeric;
  v_toma     numeric;
  v_negativos jsonb;
  v_sin_catalogo text;
  v_dev      uuid;
  v_dev_lote uuid;
begin
  -- Ventas también puede cargarla: sigue haciendo todo lo que hacía (D-factura-x-1).
  -- D-factura-x-2: también Gerencia de Producción (Naza, pedido del 2026-11-24).
  if not core.es_rol('DESPACHO', 'VENTAS', 'ADMINISTRACION', 'GERENCIA_PRODUCCION') then
    raise exception 'Cargar una factura X es de Despacho, Ventas, Administración o Gerencia de Producción.' using errcode = 'insufficient_privilege';
  end if;
  if v_numero is null then
    raise exception 'Falta el número de la factura.' using errcode = 'check_violation';
  end if;
  -- NUEVO (2026-11-25): con el número normalizado (0008-00002818 = 8-2818).
  -- NUEVO (2026-11-27): sin las anuladas (también en la conciliación de abajo).
  -- NUEVO (2026-12-09): el mismo criterio que factura_ya_cargada (antes solo
  -- el número: la pantalla no la veía repetida y no ofrecía «Actualizar»).
  if comercial.factura_vigente_igual(null, v_tipo, v_emisor, v_numero) is not null then
    raise exception 'La factura % % ya está cargada. Si la modificaste, usá «Actualizar la factura cargada».', v_tipo, v_numero
      using errcode = 'unique_violation';
  end if;
  if jsonb_array_length(coalesce(p_factura -> 'renglones', '[]'::jsonb)) = 0 then
    raise exception 'La factura no tiene renglones.' using errcode = 'check_violation';
  end if;

  select * into v_pedido from comercial.pedidos where id = p_pedido_id for update;
  if not found or not v_pedido.es_venta or v_pedido.eliminado_en is not null then
    raise exception 'No es un pedido de venta vigente.' using errcode = 'check_violation';
  end if;
  -- NUEVO (2026-12-07): la factura ya se hizo en Holistor, así que se carga
  -- aunque el pedido no esté aprobado (igual que «Despachado» a mano,
  -- 20261203120000). Solo un pedido cancelado la rechaza.
  if v_pedido.estado = 'CANCELADO' then
    raise exception 'El pedido % está cancelado: elegí otro pedido o cargala sin pedido (Minorista o Educadores).',
      v_pedido.numero using errcode = 'check_violation';
  end if;
  v_dep := comercial.deposito_de_venta(p_pedido_id);
  v_motivo := format('Factura X %s — pedido %s, %s', v_numero, v_pedido.numero, v_pedido.cliente)
    || case when v_pedido.estado in ('CONFIRMADO', 'EN_PRODUCCION', 'CUMPLIDO') then ''
            else format(' (sin aprobar: estaba %s)', v_pedido.estado) end;

  -- NUEVO (2026-11-25): la huella del PDF.
  insert into comercial.facturas_x (pdf_sha256, numero, fecha, pedido_id, deposito_id, cliente, total, tipo, emisor_cuit)
  values (nullif(p_factura ->> 'pdf_sha256', ''), v_numero, coalesce((p_factura ->> 'fecha')::date, current_date), p_pedido_id, v_dep,
          nullif(btrim(p_factura ->> 'cliente'), ''), (p_factura ->> 'total')::numeric, v_tipo, v_emisor)
  returning id into v_factura;

  insert into comercial.facturas_x_renglones
    (factura_id, orden, codigo, producto_id, descripcion, cantidad, precio_unitario, bonificacion_pct, subtotal)
  select v_factura, x.ord::integer, btrim(x.e ->> 'codigo'),
         (select p.id from gmp.productos p
           where upper(btrim(p.codigo_interno)) = upper(btrim(x.e ->> 'codigo')) and p.tercero_id is null),
         x.e ->> 'descripcion', (x.e ->> 'cantidad')::numeric, (x.e ->> 'precio_unitario')::numeric,
         (x.e ->> 'bonificacion_pct')::numeric, (x.e ->> 'subtotal')::numeric
    from jsonb_array_elements(p_factura -> 'renglones') with ordinality as x(e, ord);

  select string_agg(distinct codigo, ', ') into v_sin_catalogo
    from comercial.facturas_x_renglones where factura_id = v_factura and producto_id is null;

  insert into comercial.despachos_pt (pedido_id, deposito_id, con_faltantes, observacion, factura_x_id)
  values (p_pedido_id, v_dep,
          exists (select 1 from comercial.pedido_renglones pr
                   where pr.pedido_id = p_pedido_id and not pr.anulado
                     and pr.cantidad > coalesce((select sum(fr.cantidad)
                                                   from comercial.facturas_x_renglones fr
                                                   join comercial.facturas_x f on f.id = fr.factura_id
                                                  where f.pedido_id = p_pedido_id and f.anulada_en is null
                                                    and fr.producto_id = pr.producto_id), 0)),
          v_motivo, v_factura)
  returning id into v_despacho;

  -- Por producto: todo lo facturado al pedido contra todo lo que ya salió por él.
  for r in
    with fact as (
      select fr.producto_id, sum(fr.cantidad) as facturado
        from comercial.facturas_x_renglones fr
        join comercial.facturas_x f on f.id = fr.factura_id
       where f.pedido_id = p_pedido_id and f.anulada_en is null and fr.producto_id is not null
       group by fr.producto_id
    ), sal as (
      select producto_id,
             sum(-cantidad) filter (where tipo in ('SALIDA_VENTA', 'ENTRADA_DEVOLUCION')) as salido
        from comercial.movimientos_pt
       where (documento_tipo = 'PEDIDO' and documento_id = p_pedido_id)
          or (documento_tipo = 'FACTURA_X'
              and documento_id in (select id from comercial.facturas_x where pedido_id = p_pedido_id and anulada_en is null))
       group by producto_id
    )
    select coalesce(fact.producto_id, sal.producto_id) as producto_id,
           coalesce(fact.facturado, 0) - coalesce(sal.salido, 0) as dif
      from fact full join sal on sal.producto_id = fact.producto_id
     where coalesce(fact.facturado, 0) <> coalesce(sal.salido, 0)
     order by 1
  loop
    v_dif := r.dif;

    if v_dif < 0 then
      -- La factura dice menos de lo que ya había salido: vuelve al depósito y
      -- al lote de donde salió más (un pedido pudo salir de dos). Si ese lote
      -- ya no es despachable (bloqueo, vencimiento), vuelve sin lote.
      v_dev := null;
      v_dev_lote := null;
      select m.deposito_id, m.orden_id into v_dev, v_dev_lote
        from comercial.movimientos_pt m
       where m.producto_id = r.producto_id
         and ((m.documento_tipo = 'PEDIDO' and m.documento_id = p_pedido_id)
              or (m.documento_tipo = 'FACTURA_X'
                  and m.documento_id in (select id from comercial.facturas_x where pedido_id = p_pedido_id and anulada_en is null)))
       group by m.deposito_id, m.orden_id
      having sum(-m.cantidad) > 0
       order by sum(-m.cantidad) desc
       limit 1;
      if v_dev_lote is not null and not gmp.lote_despachable(v_dev_lote) then
        v_dev_lote := null;
      end if;
      insert into comercial.movimientos_pt
        (producto_id, deposito_id, tipo, cantidad, motivo, documento_tipo, documento_id, despacho_id, orden_id)
      values (r.producto_id, coalesce(v_dev, v_dep), 'ENTRADA_DEVOLUCION', -v_dif,
              v_motivo || case when v_dev_lote is null then ': no salió (vuelve sin lote)' else ': no salió' end,
              'FACTURA_X', v_factura, v_despacho, v_dev_lote);
      continue;
    end if;

    -- Lo reservado para este pedido se consume primero.
    v_rest := v_dif;
    for res in
      select id, cantidad - consumido as pendiente
        from comercial.reservas_pt
       where pedido_id = p_pedido_id and deposito_id = v_dep and producto_id = r.producto_id
         and not liberada and cantidad > consumido
       order by creado_en
       for update
    loop
      exit when v_rest <= 0;
      v_toma := least(v_rest, res.pendiente);
      update comercial.reservas_pt set consumido = consumido + v_toma where id = res.id;
      v_rest := v_rest - v_toma;
    end loop;

    -- Sale de los lotes despachables (RN-51, el mismo criterio que
    -- asignar_lotes_pt); lo que no alcanza, sin lote. Con el lock del reparto
    -- (fn_movimiento_pt_lote) para que lo calculado no cambie antes del insert.
    perform pg_advisory_xact_lock(hashtextextended('pt|' || v_dep::text || '|' || r.producto_id::text, 0));
    select coalesce(sum(s), 0) into v_ok
      from (select sum(m.cantidad) s, m.orden_id
              from comercial.movimientos_pt m
             where m.deposito_id = v_dep and m.producto_id = r.producto_id
             group by m.orden_id
            having sum(m.cantidad) > 0) g
     where g.orden_id is null or gmp.lote_despachable(g.orden_id);
    v_hay := least(v_dif, v_ok);
    if v_hay > 0 then
      insert into comercial.movimientos_pt
        (producto_id, deposito_id, tipo, cantidad, motivo, documento_tipo, documento_id, despacho_id)
      values (r.producto_id, v_dep, 'SALIDA_VENTA', -v_hay, v_motivo, 'FACTURA_X', v_factura, v_despacho);
    end if;
    if v_dif > v_hay then
      perform set_config('comercial.lote_pt_asignado', '1', true);
      insert into comercial.movimientos_pt
        (producto_id, deposito_id, tipo, cantidad, motivo, documento_tipo, documento_id, despacho_id)
      values (r.producto_id, v_dep, 'SALIDA_VENTA', -(v_dif - v_hay),
              v_motivo || ': sin stock en el sistema, queda para contar', 'FACTURA_X', v_factura, v_despacho);
      perform set_config('comercial.lote_pt_asignado', '', true);
    end if;
  end loop;

  -- Lo reservado que no se mandó vuelve a quedar libre, y el pedido se cierra.
  update comercial.reservas_pt
     set liberada = true, liberada_en = now(), liberada_por = core.usuario_actual(),
         motivo_liberacion = format('Factura X %s cargada: no salió.', v_numero)
   where pedido_id = p_pedido_id and not liberada;
  if v_pedido.entregado_en is null then
    update comercial.pedidos
       set estado = 'CUMPLIDO', entregado_en = now(), entregado_por = core.usuario_actual()
     where id = p_pedido_id;
  end if;

  -- Los SKU de la factura que quedaron en negativo: hay que contarlos.
  select jsonb_agg(jsonb_build_object('producto_id', s.producto_id, 'codigo', p.codigo_interno,
                                      'producto', p.nombre, 'saldo', s.saldo) order by p.codigo_interno)
    into v_negativos
    from (select m.producto_id, sum(m.cantidad) as saldo
            from comercial.movimientos_pt m
           where m.deposito_id = v_dep
             and m.producto_id in (select producto_id from comercial.facturas_x_renglones
                                    where factura_id = v_factura and producto_id is not null)
           group by m.producto_id
          having sum(m.cantidad) < 0) s
    join gmp.productos p on p.id = s.producto_id;

  return jsonb_build_object('factura_id', v_factura, 'deposito_id', v_dep,
                            'negativos', coalesce(v_negativos, '[]'::jsonb),
                            'sin_catalogo', v_sin_catalogo);
end;
$function$;

CREATE OR REPLACE FUNCTION comercial.actualizar_factura_venta(p_factura jsonb, p_pedido_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_vieja comercial.facturas_x%rowtype;
begin
  if not core.es_rol('DESPACHO', 'VENTAS', 'ADMINISTRACION', 'GERENCIA_PRODUCCION') then
    raise exception 'Actualizar una factura es de Despacho, Ventas, Administración o Gerencia de Producción.'
      using errcode = 'insufficient_privilege';
  end if;

  -- El mismo criterio que factura_ya_cargada para «mismo comprobante».
  -- NUEVO (2026-12-09): factura_vigente_igual, que acepta las cargadas con pedido sin CUIT.
  select f.* into v_vieja
    from comercial.facturas_x f
   where f.id = comercial.factura_vigente_igual(null, p_factura ->> 'tipo', p_factura ->> 'emisor_cuit', p_factura ->> 'numero')
   for update;
  if not found then
    raise exception 'No hay una factura cargada con ese comprobante para actualizar.'
      using errcode = 'check_violation';
  end if;
  if v_vieja.pdf_sha256 = p_factura ->> 'pdf_sha256' then
    raise exception 'Es el mismo PDF que ya está cargado: no hay nada que actualizar.'
      using errcode = 'check_violation';
  end if;

  perform comercial.anular_factura_venta(
    v_vieja.id,
    'Reemplazada por la versión modificada del mismo comprobante (actualizar factura).');

  if p_pedido_id is not null then
    return comercial.cargar_factura_x(p_pedido_id, p_factura);
  end if;
  return comercial.cargar_factura_venta(p_factura);
end;
$function$;

