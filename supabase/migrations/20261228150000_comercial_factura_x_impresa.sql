-- Propósito: la factura X impresa como la de Holistor:
--            1. la bonificación general del pedido va al pie, separada de la de
--               cada producto (caja cerrada o precio especial);
--            2. guarda los datos fiscales de quien la emite, como la A y la B;
--            3. sin pedido, también lleva una bonificación general.
-- Reglas:    RN-54 y RN-55 sin cambios. D-factura-x-impresa-1.
-- Fecha:     2026-12-28
--
-- comercial.facturas_x_renglones no cambia: guarda el precio final exacto de
-- cada producto, que usan las notas de crédito y la cuenta corriente. Lo que
-- se imprime se guarda aparte, al emitir, y suma el mismo total.
--
-- El emisor es la fila de comercial.configuracion_fiscal con el CUIT de las X
-- (sin activar: no factura por ARCA). Se carga como dato, no acá.

alter table comercial.facturas_x_emitidas
  add column emisor_datos             jsonb,
  add column bonificacion_general_pct numeric(5,2) check (bonificacion_general_pct between 0 and 100),
  add column renglones_impresos       jsonb check (jsonb_typeof(renglones_impresos) = 'array');
comment on column comercial.facturas_x_emitidas.emisor_datos is
  'Foto de los datos fiscales que imprime la X, al emitirla. NULL: la baja de stock de una electrónica, o anterior al 2026-12-28.';
comment on column comercial.facturas_x_emitidas.bonificacion_general_pct is
  'Bonificación de toda la factura, que se imprime al pie. NULL: nota, electrónica o anterior al 2026-12-28.';
comment on column comercial.facturas_x_emitidas.renglones_impresos is
  'Renglones como se imprimen, antes de la bonificación general: [{producto_id, codigo, descripcion, cantidad, '
  'precio_unitario, bonificacion_pct, subtotal}]. La diferencia entre su suma y el total es la bonificación general.';

-- Vale para la factura y para sus notas, sin tocar cada función que emite.
create function comercial.fn_factura_x_foto_emisor()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  select jsonb_strip_nulls(jsonb_build_object(
           'razon_social', c.razon_social, 'cuit', c.cuit_emisor, 'condicion_iva', c.condicion_iva,
           'domicilio', c.domicilio, 'localidad', c.localidad, 'codigo_postal', c.codigo_postal,
           'provincia', c.provincia, 'iibb', c.iibb, 'inicio_actividades', c.inicio_actividades))
    into new.emisor_datos
    from comercial.configuracion_fiscal c
   where c.cuit_emisor = '27309580597'
   order by c.creado_en desc limit 1;
  return new;
end;
$$;
revoke execute on function comercial.fn_factura_x_foto_emisor() from public, anon, authenticated;
create trigger trg_facturas_x_emitidas_emisor before insert on comercial.facturas_x_emitidas
  for each row when (new.factura_id is null)
  execute function comercial.fn_factura_x_foto_emisor();

-- Los renglones de un pedido como se imprimen. Se llama con las cantidades a
-- facturar ya fijadas (fn_fijar_cantidades_factura).
create function comercial.fn_renglones_impresos_x(p_pedido_id uuid, p_general numeric)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with base as (
    select f.producto_id, f.codigo, f.descripcion, f.cantidad, f.precio_iva, r.cantidad as pedido,
           coalesce(nullif(r.precio_base, 0), f.precio_lista_iva) as lista,
           coalesce(r.descuento_caja_pct, 0) as caja_pct,
           coalesce(r.cantidad_caja, r.cantidad) as en_caja,
           1 - p_general / 100 as queda
      from comercial.fn_renglones_a_facturar(p_pedido_id) f
      join comercial.pedido_renglones r
        on r.pedido_id = p_pedido_id and r.producto_id = f.producto_id and not r.anulado
  ), propia as (
    -- El precio del pedido va redondeado a pesos: si da lo mismo que general +
    -- caja, es ese porcentaje y no 4,98.
    select b.*, abs(b.precio_iva - b.lista * b.queda * (1 - b.caja_pct * b.en_caja / b.pedido / 100))
                <= greatest(2, b.precio_iva * 0.005) as cierra
      from base b
  ), renglon as (
    -- Caja mixta entera: las sueltas y las de caja, cada una con lo suyo.
    select p.producto_id, p.codigo, p.descripcion, x.cantidad, p.lista as precio, x.pct, x.orden
      from propia p
      cross join lateral (values (1, p.pedido - p.en_caja, 0::numeric), (2, p.en_caja, p.caja_pct)) x(orden, cantidad, pct)
     where p.cierra and p.cantidad = p.pedido and x.cantidad > 0
    union all
    -- Facturada en parte, todas las unidades llevan el precio promedio del renglón.
    select p.producto_id, p.codigo, p.descripcion, p.cantidad, p.lista, round(p.caja_pct * p.en_caja / p.pedido, 2), 1
      from propia p
     where p.cierra and p.cantidad <> p.pedido
    union all
    -- Precio especial: lo que baja además de la general es del producto; si es
    -- más caro que con la general, se muestra el precio que da ese final.
    select p.producto_id, p.codigo, p.descripcion, p.cantidad,
           case when e.pct < 0 then round(p.precio_iva / p.queda, 2) else p.lista end, greatest(e.pct, 0), 1
      from propia p
      cross join lateral (
        select coalesce(round((1 - p.precio_iva / nullif(p.lista * p.queda, 0)) * 100, 2), 0) as pct
      ) e
     where not p.cierra
  )
  select jsonb_agg(jsonb_build_object(
           'producto_id', producto_id, 'codigo', codigo, 'descripcion', descripcion, 'cantidad', cantidad,
           'precio_unitario', precio, 'bonificacion_pct', pct,
           'subtotal', round(cantidad * precio * (1 - pct / 100), 2)) order by codigo, orden)
    from renglon;
$$;
comment on function comercial.fn_renglones_impresos_x(uuid, numeric) is
  'Renglones de una X de pedido como se imprimen: precio de lista y la bonificación propia de cada producto (caja o '
  'precio especial), sin la general (D-factura-x-impresa-1).';
revoke execute on function comercial.fn_renglones_impresos_x(uuid, numeric) from public, anon, authenticated;

-- Copia de la vigente (20261223180000 con los cambios de 20261223190000 y
-- 20261224150000). NUEVO: p_bonificacion_general y lo que se imprime.
drop function comercial.emitir_factura_x(uuid, jsonb, jsonb, text, uuid, text, text);
create function comercial.emitir_factura_x(
  p_pedido_id            uuid    default null,
  p_cantidades           jsonb   default null,  -- con pedido: {producto_id: cantidad}
  p_renglones            jsonb   default null,  -- sin pedido: [{producto_id, cantidad, precio, bonificacion}]
  p_canal                text    default 'MAYORISTA',
  p_cliente_id           uuid    default null,
  p_cliente              text    default null,
  p_condicion_venta      text    default null,
  p_bonificacion_general numeric default 0      -- sin pedido; con pedido es el descuento del pedido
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
  v_general   numeric;
  v_impresos  jsonb;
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
    if v_pedido.estado in ('BORRADOR', 'CANCELADO', 'ESPERANDO_FECHA', 'FECHA_PROPUESTA') then
      raise exception 'No se factura un pedido en %.', v_pedido.estado using errcode = 'check_violation';
    end if;
    if comercial.fn_electronica_debe_stock(p_pedido_id) then
      raise exception 'El pedido tiene una factura de ARCA en curso o que todavía no bajó el stock: resolvela primero en el pedido.'
        using errcode = 'check_violation';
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
    -- NUEVO: el descuento del pedido, fijado o por la escala, como en recalcular_venta.
    v_general := coalesce(v_pedido.descuento_pct, comercial.descuento_por_monto(
      (select sum(pr.cantidad * coalesce(pr.precio_base, 0)) from comercial.pedido_renglones pr
        where pr.pedido_id = p_pedido_id and not pr.anulado)));
    v_impresos := comercial.fn_renglones_impresos_x(p_pedido_id, v_general);
  else
    if jsonb_typeof(coalesce(p_renglones, 'null'::jsonb)) <> 'array' then
      raise exception 'La factura no tiene productos.' using errcode = 'check_violation';
    end if;
    -- NUEVO: la bonificación general, aparte de la de cada producto.
    v_general := round(coalesce(p_bonificacion_general, 0), 2);
    if v_general not between 0 and 100 then
      raise exception 'La bonificación general va de 0 a 100.' using errcode = 'check_violation';
    end if;
    select jsonb_agg(jsonb_build_object('codigo', x.codigo, 'descripcion', x.nombre, 'cantidad', x.cantidad,
                                        'precio_unitario', x.precio,
                                        'bonificacion_pct', round((1 - x.neto) * 100, 2),
                                        'subtotal', round(x.cantidad * x.precio * x.neto, 2)) order by x.ord),
           sum(round(x.cantidad * x.precio * x.neto, 2)),
           jsonb_agg(jsonb_build_object('producto_id', x.id, 'codigo', x.codigo, 'descripcion', x.nombre,
                                        'cantidad', x.cantidad, 'precio_unitario', x.precio, 'bonificacion_pct', x.bonif,
                                        'subtotal', round(x.cantidad * x.precio * (1 - x.bonif / 100), 2)) order by x.ord)
      into v_renglones, v_total, v_impresos
      from (select e.ord, p.id, p.codigo_interno as codigo, p.nombre, (e.v ->> 'cantidad')::numeric as cantidad,
                   (e.v ->> 'precio')::numeric as precio, b.bonif, (1 - b.bonif / 100) * (1 - v_general / 100) as neto
              from jsonb_array_elements(p_renglones) with ordinality e(v, ord)
              join gmp.productos p on p.id = (e.v ->> 'producto_id')::uuid and p.tercero_id is null
              cross join lateral (select coalesce((e.v ->> 'bonificacion')::numeric, 0) as bonif) b) x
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
                                  'cliente', v_nombre, 'cliente_id', v_cliente.id, 'total', v_total, 'renglones', v_renglones,
                                  'canal', case when p_pedido_id is null then p_canal else 'MAYORISTA' end);
  v_res := case when p_pedido_id is null then comercial.cargar_factura_venta(v_factura)
                else comercial.cargar_factura_x(p_pedido_id, v_factura) end;

  insert into comercial.facturas_x_emitidas (factura_x_id, receptor_datos, condicion_venta,
                                             bonificacion_general_pct, renglones_impresos)
  values ((v_res ->> 'factura_id')::uuid,
          jsonb_strip_nulls(jsonb_build_object(
            'razon_social', v_nombre, 'condicion_iva', v_cliente.condicion_iva,
            'tipo_documento', v_cliente.tipo_documento, 'numero_documento', v_cliente.numero_documento,
            'domicilio', v_cliente.domicilio, 'localidad', v_cliente.localidad, 'provincia', v_cliente.provincia)),
          coalesce(nullif(btrim(p_condicion_venta), ''), v_pedido.forma_pago),
          v_general, v_impresos);
  return v_res || jsonb_build_object('numero', v_numero, 'total', v_total);
end;
$$;
comment on function comercial.emitir_factura_x(uuid, jsonb, jsonb, text, uuid, text, text, numeric) is
  'Emite una factura X desde la app (D-factura-x-app-1): la numera en el punto 101 y la carga con cargar_factura_x o '
  'cargar_factura_venta, que bajan el stock. Guarda lo que se imprime (D-factura-x-impresa-1). No va a ARCA. Se anula '
  'con anular_factura_venta.';
revoke execute on function comercial.emitir_factura_x(uuid, jsonb, jsonb, text, uuid, text, text, numeric) from public, anon;
grant execute on function comercial.emitir_factura_x(uuid, jsonb, jsonb, text, uuid, text, text, numeric) to authenticated;
