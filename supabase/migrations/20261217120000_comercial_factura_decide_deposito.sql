-- ---------------------------------------------------------------------------
-- Propósito : La factura decide de qué depósito se descuenta (pedido del
--             2026-12-17). El PDF de Holistor trae «Depósito: N»; el lector
--             lo manda como deposito_holistor y la base lo traduce con
--             comercial.depositos_holistor: 6 Berna, 7 Calle 5, 3 fábrica
--             (números que dio el usuario el 2026-12-17).
--             · Con número conocido, manda la factura: por encima del
--               depósito del pedido (mayorista) y de Berna (Educadores y
--               Minorista).
--             · Con un número que no está en la tabla, la carga se rechaza:
--               no se adivina un depósito.
--             · Sin número (PDF de otro formato), sigue como antes.
--             actualizar_factura_venta llama a estas dos, así que también
--             toma el depósito de la factura nueva.
-- Reglas    : D-factura-x-1 (factura X), RN-54 (el movimiento no se edita:
--             lo ya cargado no se toca, esto vale para lo que se cargue).
-- Fecha     : 2026-12-17
-- ---------------------------------------------------------------------------

create table comercial.depositos_holistor (
  numero      integer primary key check (numero > 0),
  deposito_id uuid not null unique references gmp.depositos(id),
  creado_en   timestamptz not null default now()
);

comment on table comercial.depositos_holistor is
  'Número de depósito de Holistor («Depósito: N» de la factura) → depósito del sistema (2026-12-17). '
  'Se cambia con una migración.';

alter table comercial.depositos_holistor enable row level security;
alter table comercial.depositos_holistor force row level security;
grant select on comercial.depositos_holistor to authenticated;

create policy depositos_holistor_select_authenticated on comercial.depositos_holistor
  for select to authenticated
  using (core.rol() is not null);
comment on policy depositos_holistor_select_authenticated on comercial.depositos_holistor is
  'La ve todo usuario con rol, como gmp.depositos. Sin INSERT, UPDATE ni DELETE: se fija por migración.';

select core.adjuntar_auditoria('comercial.depositos_holistor');

insert into comercial.depositos_holistor (numero, deposito_id)
select v.numero, d.id
  from (values (6, 'BER'), (7, 'C5'), (3, 'PTF')) as v(numero, dep)
  join gmp.depositos d on d.numero = v.dep;

do $$
begin
  if (select count(*) from comercial.depositos_holistor) <> 3 then
    raise exception 'Falta alguno de los depósitos BER, C5 o PTF.';
  end if;
end;
$$;

-- El depósito de una factura: el de su «Depósito: N», o p_defecto si no trae.
create or replace function comercial.deposito_de_factura(p_factura jsonb, p_defecto uuid)
returns uuid
language plpgsql
stable
set search_path = ''
as $$
declare
  v_txt text := nullif(btrim(p_factura ->> 'deposito_holistor'), '');
  v_dep uuid;
begin
  if v_txt is null then
    return p_defecto;
  end if;
  select deposito_id into v_dep
    from comercial.depositos_holistor
   where v_txt ~ '^\d+$' and numero = v_txt::integer;
  if v_dep is null then
    raise exception 'La factura dice «Depósito: %», que no corresponde a ningún depósito del sistema (6 Berna, 7 Calle 5, 3 fábrica).', v_txt
      using errcode = 'check_violation';
  end if;
  return v_dep;
end;
$$;

comment on function comercial.deposito_de_factura(jsonb, uuid) is
  'Depósito de una factura de venta según su «Depósito: N» de Holistor (comercial.depositos_holistor); '
  'p_defecto si no lo trae. Rechaza un número desconocido (2026-12-17).';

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
  -- NUEVO (2026-12-17): el depósito lo dice la factura (Holistor); si no lo
  -- trae, el del pedido como antes.
  v_dep := comercial.deposito_de_factura(p_factura, comercial.deposito_de_venta(p_pedido_id));
  v_motivo := format('Factura X %s — pedido %s, %s', v_numero, v_pedido.numero, v_pedido.cliente)
    || case when v_pedido.estado in ('CONFIRMADO', 'EN_PRODUCCION', 'CUMPLIDO') then ''
            else format(' (sin aprobar: estaba %s)', v_pedido.estado) end;

  -- NUEVO (2026-11-25): la huella del PDF.
  insert into comercial.facturas_x (pdf_sha256, numero, fecha, pedido_id, deposito_id, cliente, total, tipo, emisor_cuit)
  values (nullif(p_factura ->> 'pdf_sha256', ''), v_numero, coalesce((p_factura ->> 'fecha')::date, comercial.hoy()), p_pedido_id, v_dep,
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

  -- Educadores y Minorista salen de Berna (pedido del 2026-11-18), salvo que
  -- la factura diga otro depósito (NUEVO 2026-12-17).
  v_dep := comercial.deposito_de_factura(
    p_factura, (select id from gmp.depositos where numero = 'BER' and activo));
  if v_dep is null then
    raise exception 'No existe el depósito de Berna (BER).';
  end if;
  v_motivo := format('Factura %s %s — %s, %s', v_tipo, v_numero, initcap(v_canal),
                     coalesce(nullif(btrim(p_factura ->> 'cliente'), ''), 'sin cliente'));

  -- NUEVO (2026-11-25): la huella del PDF.
  insert into comercial.facturas_x (pdf_sha256, numero, fecha, pedido_id, deposito_id, cliente, total, tipo, emisor_cuit, canal)
  values (nullif(p_factura ->> 'pdf_sha256', ''), v_numero, coalesce((p_factura ->> 'fecha')::date, comercial.hoy()), null, v_dep,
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
