-- Propósito: 1. la app emite las facturas X (con pedido o sin él), con
--               numeración propia, y bajan el stock por el mismo camino que
--               las que se cargan en PDF;
--            2. la factura electrónica de un pedido de venta toma las
--               cantidades que se eligen al emitir y, al autorizarla ARCA en
--               producción, baja el stock una sola vez;
--            3. Gerencia también carga, emite y anula facturas de venta.
-- Reglas:    RN-51 (sale de lotes despachables, dentro de cargar_factura_x),
--            RN-54 (se anula con movimientos inversos), RN-55 (contador con
--            FOR UPDATE, sin secuencia), RN-56 (la autorizada se anula con
--            nota de crédito). D-factura-x-app-1, D-facturacion-iva-total-1.
-- Fecha:     2026-12-23
--
-- La X es un comprobante interno: no va a ARCA y no es válida como factura.

-- ===========================================================================
-- 1. Quién: también Gerencia (pedido del 2026-12-17)
-- ===========================================================================
-- Solo cambia la lista de roles; el resto de cada función queda igual. Si la
-- lista no es la esperada, la migración falla en vez de seguir.
do $$
declare
  f     text;
  v_def text;
  v_old constant text := $r$core.es_rol('DESPACHO', 'VENTAS', 'ADMINISTRACION', 'GERENCIA_PRODUCCION')$r$;
  v_new constant text := $r$core.es_rol('DESPACHO', 'VENTAS', 'ADMINISTRACION', 'GERENCIA_PRODUCCION', 'GERENCIA')$r$;
begin
  foreach f in array array['cargar_factura_x(uuid,jsonb)', 'cargar_factura_venta(jsonb)',
                           'anular_factura_venta(uuid,text)', 'actualizar_factura_venta(jsonb,uuid)'] loop
    v_def := pg_get_functiondef(('comercial.' || f)::regprocedure);
    if position(v_old in v_def) = 0 then
      raise exception 'comercial.% no tiene la lista de roles esperada.', f;
    end if;
    execute replace(v_def, v_old, v_new);
  end loop;
end;
$$;

-- ===========================================================================
-- 2. Lo que la app emitió
-- ===========================================================================

create table comercial.contadores_factura_x (
  punto_venta integer primary key check (punto_venta between 1 and 99999),
  ultimo      integer not null default 0 check (ultimo >= 0)
);
comment on table comercial.contadores_factura_x is
  'Último número de factura X emitido por la app (RN-55). El punto 101 es de la app: Holistor usa 8 y 100.';
insert into comercial.contadores_factura_x (punto_venta) values (101);

create table comercial.facturas_x_emitidas (
  factura_x_id    uuid primary key references comercial.facturas_x(id),
  factura_id      uuid unique references comercial.facturas(id),
  receptor_datos  jsonb not null default '{}'::jsonb,
  condicion_venta text,
  emitida_en      timestamptz not null default now()
);
comment on table comercial.facturas_x_emitidas is
  'Facturas de venta que no vienen de un PDF: una X emitida por la app (factura_id nulo) o la baja de stock de una '
  'electrónica autorizada (factura_id). Guarda la foto del cliente para imprimir la X.';

alter table comercial.contadores_factura_x enable row level security;
alter table comercial.contadores_factura_x force  row level security;
alter table comercial.facturas_x_emitidas  enable row level security;
alter table comercial.facturas_x_emitidas  force  row level security;
grant select on comercial.contadores_factura_x, comercial.facturas_x_emitidas to authenticated;
create policy contadores_factura_x_select_authenticated on comercial.contadores_factura_x
  for select to authenticated using (core.rol() is not null);
comment on policy contadores_factura_x_select_authenticated on comercial.contadores_factura_x is
  'RN-55: se lee; solo lo mueve comercial.emitir_factura_x.';
create policy facturas_x_emitidas_select_authenticated on comercial.facturas_x_emitidas
  for select to authenticated using (core.rol() is not null);
comment on policy facturas_x_emitidas_select_authenticated on comercial.facturas_x_emitidas is
  'Como facturas_x: la ven todos; solo la escriben las funciones de emisión.';
select core.adjuntar_auditoria('comercial.contadores_factura_x');
select core.adjuntar_auditoria('comercial.facturas_x_emitidas');
create trigger trg_facturas_x_emitidas_inmutable before update or delete on comercial.facturas_x_emitidas
  for each row execute function comercial.fn_factura_x_inmutable();

-- La baja de stock de una electrónica no se anula suelta: primero la nota de crédito.
create function comercial.fn_factura_arca_no_se_anula_suelta()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if exists (select 1 from comercial.facturas_x_emitidas e
              where e.factura_x_id = new.id and e.factura_id is not null
                and not exists (select 1 from comercial.facturas nc
                                 where nc.factura_asociada_id = e.factura_id and nc.estado = 'AUTORIZADA')) then
    raise exception 'La factura % % está autorizada por ARCA: se anula con nota de crédito, desde el pedido.', new.tipo, new.numero
      using errcode = 'restrict_violation';
  end if;
  return new;
end;
$$;
create trigger trg_facturas_x_arca before update on comercial.facturas_x
  for each row when (old.anulada_en is null and new.anulada_en is not null)
  execute function comercial.fn_factura_arca_no_se_anula_suelta();

-- ===========================================================================
-- 3. Qué queda por facturar de un pedido, y a qué precio
-- ===========================================================================

create function comercial.renglones_por_facturar(p_pedido_id uuid)
returns table (producto_id uuid, codigo text, descripcion text, pedido numeric, facturado numeric,
               precio_unitario numeric, alicuota_iva numeric, precio_lista_iva numeric,
               bonificacion_pct numeric, precio_iva numeric)
language sql
stable
set search_path = ''
as $$
  select r.producto_id, pr.codigo_interno, pr.nombre, r.cantidad, coalesce(fx.cantidad, 0),
         r.precio_unitario, r.alicuota_iva, l.lista,
         round(case when l.lista > 0 then (1 - v.precio / l.lista) * 100 else 0 end, 2), v.precio
    from comercial.pedido_renglones r
    join gmp.productos pr on pr.id = r.producto_id
    left join (
      select fr.producto_id, sum(fr.cantidad) as cantidad
        from comercial.facturas_x f
        join comercial.facturas_x_renglones fr on fr.factura_id = f.id
       where f.pedido_id = p_pedido_id and f.anulada_en is null and f.comprobante = 'FACTURA'
       group by fr.producto_id
    ) fx on fx.producto_id = r.producto_id
    cross join lateral (select round(r.precio_unitario * (1 + r.alicuota_iva / 100), 4) as calculado) c
    cross join lateral (
      select case when abs(r.precio_final - c.calculado) < 0.02 then r.precio_final else c.calculado end as precio
    ) v
    cross join lateral (
      select case when v.precio = r.precio_final and r.precio_base > v.precio then r.precio_base else v.precio end as lista
    ) l
   where r.pedido_id = p_pedido_id and not r.anulado and r.precio_unitario is not null;
$$;
comment on function comercial.renglones_por_facturar(uuid) is
  'Por producto del pedido: lo pedido, lo que ya está en facturas de venta vigentes y el precio final con IVA.';
revoke execute on function comercial.renglones_por_facturar(uuid) from public, anon;
grant execute on function comercial.renglones_por_facturar(uuid) to authenticated;

-- Las cantidades a facturar de un pedido de venta: las elegidas al emitir
-- (comercial.cantidades_factura, solo dentro de la transacción); si no se
-- eligieron, las de su factura de venta ya cargada; si no hay, lo pedido. Antes
-- tomaba las salidas registradas contra el pedido, que desde D-factura-x-2 no existen.
create or replace function comercial.fn_renglones_a_facturar(p_pedido_id uuid)
returns table (producto_id uuid, codigo text, descripcion text, cantidad numeric, precio_unitario numeric,
               alicuota_iva numeric, precio_lista_iva numeric, bonificacion_pct numeric, precio_iva numeric, subtotal_iva numeric)
language sql
stable
set search_path = ''
as $$
  select r.producto_id, r.codigo, r.descripcion, x.cantidad, r.precio_unitario, r.alicuota_iva,
         r.precio_lista_iva, r.bonificacion_pct, r.precio_iva, round(x.cantidad * r.precio_iva, 2)
    from comercial.renglones_por_facturar(p_pedido_id) r
    join comercial.pedidos p on p.id = p_pedido_id
    cross join lateral (select nullif(current_setting('comercial.cantidades_factura', true), '')::jsonb as elegidas) e
    cross join lateral (
      select case
               when not p.es_venta then r.pedido
               when e.elegidas is not null then least(r.pedido, coalesce((e.elegidas ->> r.producto_id::text)::numeric, 0))
               when exists (select 1 from comercial.facturas_x f
                             where f.pedido_id = p.id and f.anulada_en is null and f.comprobante = 'FACTURA')
                 then least(r.pedido, r.facturado)
               else r.pedido
             end as cantidad
    ) x
   where x.cantidad > 0;
$$;

create function comercial.fn_fijar_cantidades_factura(p_pedido_id uuid, p_cantidades jsonb)
returns void
language plpgsql
set search_path = ''
as $$
declare
  r record;
begin
  if p_cantidades is null then
    perform set_config('comercial.cantidades_factura', '', true);
    return;
  end if;
  if jsonb_typeof(p_cantidades) <> 'object' then
    raise exception 'Las cantidades van por producto.' using errcode = 'check_violation';
  end if;
  for r in
    select k.key, k.value, x.codigo, x.pedido
      from jsonb_each(p_cantidades) k
      left join comercial.renglones_por_facturar(p_pedido_id) x on x.producto_id::text = k.key
  loop
    if r.codigo is null then
      raise exception 'Hay un producto que no está en el pedido o no tiene precio.' using errcode = 'check_violation';
    elsif jsonb_typeof(r.value) <> 'number' or (r.value #>> '{}')::numeric < 0 then
      raise exception 'La cantidad de % no es válida.', r.codigo using errcode = 'check_violation';
    elsif (r.value #>> '{}')::numeric > r.pedido then
      raise exception 'De % se pidieron %: no se factura más que eso.', r.codigo, trim_scale(r.pedido)
        using errcode = 'check_violation';
    end if;
  end loop;
  perform set_config('comercial.cantidades_factura', p_cantidades::text, true);
end;
$$;
revoke execute on function comercial.fn_fijar_cantidades_factura(uuid, jsonb) from public, anon, authenticated;

create function comercial.preparar_factura_venta(p_pedido_id uuid, p_emisor_id uuid, p_cantidades jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform comercial.fn_fijar_cantidades_factura(p_pedido_id, p_cantidades);
  return comercial.preparar_factura(p_pedido_id, p_emisor_id);
end;
$$;
comment on function comercial.preparar_factura_venta(uuid, uuid, jsonb) is
  'preparar_factura con las cantidades elegidas: {producto_id: cantidad}. Lo que no figura no se factura.';
revoke execute on function comercial.preparar_factura_venta(uuid, uuid, jsonb) from public, anon;
grant execute on function comercial.preparar_factura_venta(uuid, uuid, jsonb) to authenticated;

-- ===========================================================================
-- 4. Emitir una factura X
-- ===========================================================================

create function comercial.emitir_factura_x(
  p_pedido_id       uuid  default null,
  p_cantidades      jsonb default null,  -- con pedido: {producto_id: cantidad}
  p_renglones       jsonb default null,  -- sin pedido: [{producto_id, cantidad, precio, bonificacion}]
  p_canal           text  default 'MAYORISTA',
  p_cliente_id      uuid  default null,
  p_cliente         text  default null,
  p_condicion_venta text  default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pedido    comercial.pedidos%rowtype;
  v_cliente   comercial.clientes%rowtype;
  v_nombre    text;
  v_renglones jsonb;
  v_total     numeric;
  v_n         integer;
  v_numero    text;
  v_factura   jsonb;
  v_res       jsonb;
  r           record;
begin
  if not core.es_rol('DESPACHO', 'VENTAS', 'ADMINISTRACION', 'GERENCIA_PRODUCCION', 'GERENCIA') then
    raise exception 'Emitir una factura X es de Despacho, Ventas, Administración, Gerencia o Gerencia de Producción.'
      using errcode = 'insufficient_privilege';
  end if;

  if p_pedido_id is not null then
    -- El mismo candado que preparar_factura: dos emisiones del pedido van en fila.
    perform pg_advisory_xact_lock(hashtextextended('factura|' || p_pedido_id::text, 0));
    select * into v_pedido from comercial.pedidos where id = p_pedido_id for update;
    if not found or not v_pedido.es_venta or v_pedido.eliminado_en is not null then
      raise exception 'No es un pedido de venta vigente.' using errcode = 'check_violation';
    end if;
    if v_pedido.estado in ('BORRADOR', 'CANCELADO') then
      raise exception 'No se factura un pedido en %.', v_pedido.estado using errcode = 'check_violation';
    end if;
    if p_cantidades is null then
      raise exception 'Faltan las cantidades a facturar.' using errcode = 'check_violation';
    end if;
    perform comercial.fn_fijar_cantidades_factura(p_pedido_id, p_cantidades);
    for r in
      select f.codigo, x.pedido - x.facturado as pendiente
        from comercial.fn_renglones_a_facturar(p_pedido_id) f
        join comercial.renglones_por_facturar(p_pedido_id) x using (producto_id)
       where f.cantidad > x.pedido - x.facturado
    loop
      raise exception 'De % quedan % por facturar en este pedido.', r.codigo, trim_scale(greatest(r.pendiente, 0))
        using errcode = 'check_violation';
    end loop;
    select jsonb_agg(jsonb_build_object('codigo', f.codigo, 'descripcion', f.descripcion, 'cantidad', f.cantidad,
                                        'precio_unitario', f.precio_lista_iva, 'bonificacion_pct', f.bonificacion_pct,
                                        'subtotal', f.subtotal_iva) order by f.codigo), sum(f.subtotal_iva)
      into v_renglones, v_total
      from comercial.fn_renglones_a_facturar(p_pedido_id) f;
  else
    if jsonb_typeof(coalesce(p_renglones, 'null'::jsonb)) <> 'array' then
      raise exception 'La factura no tiene productos.' using errcode = 'check_violation';
    end if;
    select jsonb_agg(jsonb_build_object('codigo', x.codigo, 'descripcion', x.nombre, 'cantidad', x.cantidad,
                                        'precio_unitario', x.precio, 'bonificacion_pct', x.bonif,
                                        'subtotal', round(x.cantidad * x.precio * (1 - x.bonif / 100), 2)) order by x.ord),
           sum(round(x.cantidad * x.precio * (1 - x.bonif / 100), 2))
      into v_renglones, v_total
      from (select e.ord, p.codigo_interno as codigo, p.nombre, (e.v ->> 'cantidad')::numeric as cantidad,
                   (e.v ->> 'precio')::numeric as precio, coalesce((e.v ->> 'bonificacion')::numeric, 0) as bonif
              from jsonb_array_elements(p_renglones) with ordinality e(v, ord)
              join gmp.productos p on p.id = (e.v ->> 'producto_id')::uuid and p.tercero_id is null) x
     where x.cantidad > 0 and x.precio >= 0 and x.bonif between 0 and 100;
    if coalesce(jsonb_array_length(v_renglones), 0) <> jsonb_array_length(p_renglones) then
      raise exception 'Revisá los productos: cada uno lleva cantidad mayor que cero, precio y bonificación de 0 a 100.'
        using errcode = 'check_violation';
    end if;
  end if;
  if v_renglones is null then
    raise exception 'La factura no tiene productos.' using errcode = 'check_violation';
  end if;

  select * into v_cliente from comercial.clientes where id = coalesce(v_pedido.cliente_id, p_cliente_id);
  v_nombre := coalesce(v_cliente.razon_social, v_pedido.cliente, nullif(btrim(p_cliente), ''));
  if v_nombre is null then
    raise exception 'Falta el cliente.' using errcode = 'check_violation';
  end if;

  -- RN-55: el número se toma con la fila bloqueada y en la misma transacción.
  select ultimo + 1 into v_n from comercial.contadores_factura_x where punto_venta = 101 for update;
  update comercial.contadores_factura_x set ultimo = v_n where punto_venta = 101;
  v_numero := '00101-' || lpad(v_n::text, 8, '0');

  v_factura := jsonb_build_object('numero', v_numero, 'tipo', 'X', 'emisor_cuit', '', 'fecha', comercial.hoy(),
                                  'cliente', v_nombre, 'total', v_total, 'renglones', v_renglones,
                                  'canal', case when p_pedido_id is null then p_canal else 'MAYORISTA' end);
  v_res := case when p_pedido_id is null then comercial.cargar_factura_venta(v_factura)
                else comercial.cargar_factura_x(p_pedido_id, v_factura) end;

  insert into comercial.facturas_x_emitidas (factura_x_id, receptor_datos, condicion_venta)
  values ((v_res ->> 'factura_id')::uuid,
          jsonb_strip_nulls(jsonb_build_object(
            'razon_social', v_nombre, 'condicion_iva', v_cliente.condicion_iva,
            'tipo_documento', v_cliente.tipo_documento, 'numero_documento', v_cliente.numero_documento,
            'domicilio', v_cliente.domicilio, 'localidad', v_cliente.localidad, 'provincia', v_cliente.provincia)),
          coalesce(nullif(btrim(p_condicion_venta), ''), v_pedido.forma_pago));
  return v_res || jsonb_build_object('numero', v_numero, 'total', v_total);
end;
$$;
comment on function comercial.emitir_factura_x(uuid, jsonb, jsonb, text, uuid, text, text) is
  'Emite una factura X desde la app (D-factura-x-app-1): la numera en el punto 101 y la carga con cargar_factura_x o '
  'cargar_factura_venta, que bajan el stock. No va a ARCA. Se anula con anular_factura_venta.';
revoke execute on function comercial.emitir_factura_x(uuid, jsonb, jsonb, text, uuid, text, text) from public, anon;
grant execute on function comercial.emitir_factura_x(uuid, jsonb, jsonb, text, uuid, text, text) to authenticated;

-- ===========================================================================
-- 5. La electrónica autorizada baja el stock
-- ===========================================================================

create function comercial.descontar_stock_factura(p_factura_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  f     comercial.facturas%rowtype;
  v_res jsonb;
begin
  select * into f from comercial.facturas where id = p_factura_id for update;
  if not found or f.ambiente <> 'PRODUCCION' or f.comprobante <> 'FACTURA' or f.estado <> 'AUTORIZADA'
     or not exists (select 1 from comercial.pedidos p where p.id = f.pedido_id and p.es_venta)
     or exists (select 1 from comercial.facturas nc where nc.factura_asociada_id = f.id and nc.estado = 'AUTORIZADA') then
    raise exception 'Esa factura no baja stock.' using errcode = 'check_violation';
  end if;
  if exists (select 1 from comercial.facturas_x x
              where x.pedido_id = f.pedido_id and x.anulada_en is null and x.comprobante = 'FACTURA') then
    raise exception 'El pedido ya tiene una factura de venta que bajó el stock.' using errcode = 'unique_violation';
  end if;
  v_res := comercial.cargar_factura_x(f.pedido_id, jsonb_build_object(
    'numero', lpad(f.punto_venta::text, 5, '0') || '-' || lpad(f.numero::text, 8, '0'),
    'tipo', f.tipo,
    'emisor_cuit', regexp_replace(f.cuit_emisor, '^(\d{2})(\d{8})(\d)$', '\1-\2-\3'),
    'fecha', f.fecha, 'cliente', f.receptor_datos ->> 'razon_social', 'total', f.importe_total,
    'renglones', (select jsonb_agg(jsonb_build_object('codigo', r.codigo, 'descripcion', r.descripcion,
                            'cantidad', r.cantidad, 'precio_unitario', r.precio_lista_iva,
                            'bonificacion_pct', r.bonificacion_pct, 'subtotal', r.subtotal_iva) order by r.codigo)
                    from comercial.factura_renglones r where r.factura_id = f.id)));
  insert into comercial.facturas_x_emitidas (factura_x_id, factura_id, receptor_datos)
  values ((v_res ->> 'factura_id')::uuid, f.id, coalesce(f.receptor_datos, '{}'::jsonb));
  return v_res;
end;
$$;
comment on function comercial.descontar_stock_factura(uuid) is
  'Baja del stock lo facturado en una electrónica autorizada en producción de un pedido de venta. La llama el trigger '
  'al autorizarse; a mano, si aquella vez no se pudo. No baja dos veces.';
revoke execute on function comercial.descontar_stock_factura(uuid) from public, anon;
grant execute on function comercial.descontar_stock_factura(uuid) to authenticated;

-- Un problema de stock no puede hacer perder el CAE que ARCA ya dio: queda el
-- aviso en el pedido, con «Descontar stock» para reintentarlo.
create function comercial.fn_factura_autorizada_stock()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_x uuid;
begin
  begin
    if new.comprobante = 'FACTURA' then
      if exists (select 1 from comercial.pedidos p where p.id = new.pedido_id and p.es_venta)
         and not exists (select 1 from comercial.facturas_x x
                          where x.pedido_id = new.pedido_id and x.anulada_en is null and x.comprobante = 'FACTURA') then
        perform comercial.descontar_stock_factura(new.id);
      end if;
    else
      select e.factura_x_id into v_x
        from comercial.facturas_x_emitidas e
        join comercial.facturas_x x on x.id = e.factura_x_id and x.anulada_en is null
       where e.factura_id = new.factura_asociada_id;
      if v_x is not null then
        perform comercial.anular_factura_venta(v_x, 'Nota de crédito: ' || coalesce(new.motivo, 'sin motivo'));
      end if;
    end if;
  exception when others then
    raise warning 'La factura % quedó autorizada, pero su stock no se movió: %', new.id, sqlerrm;
  end;
  return null;
end;
$$;
revoke execute on function comercial.fn_factura_autorizada_stock() from public, anon, authenticated;
create trigger trg_facturas_autorizada_stock after update of estado on comercial.facturas
  for each row when (new.estado = 'AUTORIZADA' and old.estado <> 'AUTORIZADA' and new.ambiente = 'PRODUCCION')
  execute function comercial.fn_factura_autorizada_stock();
