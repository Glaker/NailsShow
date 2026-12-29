-- Propósito: al emitir la X de un pedido se pueden cambiar la bonificación
--            general y la de cada producto (pedido de Johanna, 2026-12-29: el
--            descuento cambia después de la nota de pedido). Sin cambios, sale
--            con los precios del pedido, como hasta ahora.
-- Reglas:    RN-54 y RN-55 sin cambios. D-factura-x-impresa-1.
-- Fecha:     2026-12-29
--
-- El pedido no se toca: el descuento distinto queda en la factura, con quién la
-- emitió. El precio de lista es el del pedido; si un producto tiene un precio
-- especial más caro que su lista, vale el que da ese precio (el que muestra la
-- pantalla). Al cambiar un descuento se recalcula todo desde el precio de lista:
-- puede variar centavos por el redondeo a pesos del pedido.

-- El descuento general que se aplicó al pedido: el aprobado, el fijado o la escala.
create function comercial.fn_general_de_pedido(p_pedido_id uuid)
returns numeric
language sql
stable
set search_path = ''
as $$
  select coalesce(
    (select fp.descuento_aplicado from comercial.fotos_pedido fp
      where fp.pedido_id = p.id order by fp.orden desc limit 1),
    p.descuento_pct,
    comercial.descuento_por_monto((select sum(r.cantidad * coalesce(r.precio_base, 0))
                                     from comercial.pedido_renglones r where r.pedido_id = p.id and not r.anulado)))
    from comercial.pedidos p where p.id = p_pedido_id;
$$;

-- Precio de lista y bonificación propia de cada producto del pedido, sin la general.
create function comercial.fn_precios_x(p_pedido_id uuid, p_general numeric)
returns table (producto_id uuid, pedido numeric, precio_lista numeric, bonificacion_pct numeric,
               caja_pct numeric, en_caja numeric, mixta boolean)
language sql
stable
set search_path = ''
as $$
  with base as (
    select f.producto_id, f.precio_iva, r.cantidad as pedido,
           coalesce(nullif(r.precio_base, 0), f.precio_lista_iva) as lista,
           coalesce(r.descuento_caja_pct, 0) as caja_pct,
           case when coalesce(r.descuento_caja_pct, 0) = 0 then 0 else coalesce(r.cantidad_caja, r.cantidad) end as en_caja,
           1 - p_general / 100 as queda
      from comercial.renglones_por_facturar(p_pedido_id) f
      join comercial.pedido_renglones r
        on r.pedido_id = p_pedido_id and r.producto_id = f.producto_id and not r.anulado
  )
  -- El precio del pedido va redondeado a pesos: si da lo mismo que general + caja,
  -- es ese porcentaje y no 4,98. Si no, es un precio especial: lo que baja además
  -- de la general es del producto, y si es más caro, se muestra la lista que da ese final.
  select b.producto_id, b.pedido,
         case when not c.cierra and e.pct < 0 then round(b.precio_iva / b.queda, 2) else b.lista end,
         case when c.cierra then round(b.caja_pct * b.en_caja / b.pedido, 2) else greatest(e.pct, 0) end,
         b.caja_pct, b.en_caja, c.cierra and b.en_caja > 0 and b.en_caja < b.pedido
    from base b
    cross join lateral (
      select abs(b.precio_iva - b.lista * b.queda * (1 - b.caja_pct * b.en_caja / b.pedido / 100))
             <= greatest(2, b.precio_iva * 0.005) as cierra
    ) c
    cross join lateral (
      select coalesce(round((1 - b.precio_iva / nullif(b.lista * b.queda, 0)) * 100, 2), 0) as pct
    ) e;
$$;
revoke execute on function comercial.fn_general_de_pedido(uuid), comercial.fn_precios_x(uuid, numeric)
  from public, anon, authenticated;

create or replace function comercial.fn_renglones_impresos_x(p_pedido_id uuid, p_general numeric)
returns jsonb
language sql
stable
set search_path = ''
as $$
  -- Una caja mixta facturada entera va en dos renglones: sueltas y caja. En
  -- parte, todas las unidades llevan el promedio.
  select jsonb_agg(jsonb_build_object(
           'producto_id', f.producto_id, 'codigo', f.codigo, 'descripcion', f.descripcion, 'cantidad', x.cantidad,
           'precio_unitario', p.precio_lista, 'bonificacion_pct', x.pct,
           'subtotal', round(x.cantidad * p.precio_lista * (1 - x.pct / 100), 2)) order by f.codigo, x.orden)
    from comercial.fn_renglones_a_facturar(p_pedido_id) f
    join comercial.fn_precios_x(p_pedido_id, p_general) p using (producto_id)
    cross join lateral (
      select 1 as orden, f.cantidad, p.bonificacion_pct as pct where not (p.mixta and f.cantidad = p.pedido)
      union all select 1, p.pedido - p.en_caja, 0 where p.mixta and f.cantidad = p.pedido
      union all select 2, p.en_caja, p.caja_pct where p.mixta and f.cantidad = p.pedido
    ) x;
$$;

-- Lo que propone la pantalla. SECURITY DEFINER: Despacho no lee la foto del pedido.
create function comercial.descuentos_de_pedido(p_pedido_id uuid)
returns table (producto_id uuid, general_pct numeric, precio_lista numeric, bonificacion_pct numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not core.es_rol('DESPACHO', 'VENTAS', 'ADMINISTRACION', 'GERENCIA_PRODUCCION', 'GERENCIA') then
    raise exception 'Los descuentos de un pedido los ve quien emite la factura X.' using errcode = 'insufficient_privilege';
  end if;
  return query
    select p.producto_id, g.pct, p.precio_lista, p.bonificacion_pct
      from (select comercial.fn_general_de_pedido(p_pedido_id) as pct) g
      cross join lateral comercial.fn_precios_x(p_pedido_id, g.pct) p;
end;
$$;
comment on function comercial.descuentos_de_pedido(uuid) is
  'Bonificación general del pedido y, por producto, precio de lista y bonificación propia, para proponerlos al emitir una X.';
revoke execute on function comercial.descuentos_de_pedido(uuid) from public, anon;
grant execute on function comercial.descuentos_de_pedido(uuid) to authenticated;

-- emitir_factura_x: un parámetro más, y los descuentos cambiados.
do $$
declare
  v_def text := pg_get_functiondef('comercial.emitir_factura_x(uuid,jsonb,jsonb,text,uuid,text,text,numeric)'::regprocedure);
  v_ini integer;
  v_fin integer;
  v_cab constant text := 'p_bonificacion_general numeric DEFAULT 0)';
  v_des constant text := 'v_impresos := comercial.fn_renglones_impresos_x(p_pedido_id, v_general);';
begin
  v_ini := position('v_general := coalesce((select fp.descuento_aplicado' in v_def);
  v_fin := position(v_des in v_def);
  if position(v_cab in v_def) = 0 or v_ini = 0 or v_fin < v_ini then
    raise exception 'comercial.emitir_factura_x no es la esperada.';
  end if;
  v_def := substr(v_def, 1, v_ini - 1) || $r$v_general := comercial.fn_general_de_pedido(p_pedido_id);
    $r$ || v_des || $r$
    if p_bonificaciones is not null or p_bonificacion_general is not null then
      -- Descuentos cambiados al emitir: sobre el precio de lista del pedido.
      if jsonb_typeof(p_bonificaciones) <> 'object' then
        raise exception 'Las bonificaciones van por producto.' using errcode = 'check_violation';
      end if;
      if exists (select 1 from jsonb_each(p_bonificaciones) b
                  where jsonb_typeof(b.value) <> 'number'
                     or b.key not in (select f.producto_id::text from comercial.renglones_por_facturar(p_pedido_id) f)) then
        raise exception 'Una bonificación no es un número o es de un producto que no está en el pedido.'
          using errcode = 'check_violation';
      end if;
      select jsonb_agg(jsonb_build_object('codigo', x.codigo, 'descripcion', x.descripcion, 'cantidad', x.cantidad,
                                          'precio_unitario', x.precio_lista, 'bonificacion_pct', round((1 - x.neto) * 100, 2),
                                          'subtotal', round(x.cantidad * x.precio_lista * x.neto, 2)) order by x.codigo),
             sum(round(x.cantidad * x.precio_lista * x.neto, 2)),
             jsonb_agg(jsonb_build_object('producto_id', x.producto_id, 'codigo', x.codigo, 'descripcion', x.descripcion,
                                          'cantidad', x.cantidad, 'precio_unitario', x.precio_lista, 'bonificacion_pct', x.bonif,
                                          'subtotal', round(x.cantidad * x.precio_lista * (1 - x.bonif / 100), 2)) order by x.codigo),
             min(x.general)
        into v_renglones, v_total, v_impresos, v_general
        from (select f.producto_id, f.codigo, f.descripcion, f.cantidad, p.precio_lista, b.bonif, b.general,
                     (1 - b.bonif / 100) * (1 - b.general / 100) as neto
                from comercial.fn_renglones_a_facturar(p_pedido_id) f
                join comercial.fn_precios_x(p_pedido_id, v_general) p using (producto_id)
                cross join lateral (
                  select round(coalesce((p_bonificaciones ->> f.producto_id::text)::numeric, p.bonificacion_pct), 2) as bonif,
                         round(coalesce(p_bonificacion_general, v_general), 2) as general) b) x;
      if v_general not between 0 and 100
         or exists (select 1 from jsonb_array_elements(v_impresos) i
                     where (i ->> 'bonificacion_pct')::numeric not between 0 and 100) then
        raise exception 'Las bonificaciones van de 0 a 100.' using errcode = 'check_violation';
      end if;
    end if;$r$ || substr(v_def, v_fin + length(v_des));
  v_def := replace(v_def, v_cab, 'p_bonificacion_general numeric DEFAULT NULL::numeric, p_bonificaciones jsonb DEFAULT NULL::jsonb)');
  drop function comercial.emitir_factura_x(uuid, jsonb, jsonb, text, uuid, text, text, numeric);
  execute v_def;
end;
$$;
comment on function comercial.emitir_factura_x(uuid, jsonb, jsonb, text, uuid, text, text, numeric, jsonb) is
  'Emite una factura X desde la app (D-factura-x-app-1): la numera en el punto 101 y la carga con cargar_factura_x o '
  'cargar_factura_venta, que bajan el stock. Con pedido, p_bonificaciones {producto_id: %} y p_bonificacion_general '
  'cambian los descuentos; sin eso, van los del pedido. Guarda lo que se imprime (D-factura-x-impresa-1). No va a ARCA. '
  'Se anula con anular_factura_venta.';
revoke execute on function comercial.emitir_factura_x(uuid, jsonb, jsonb, text, uuid, text, text, numeric, jsonb) from public, anon;
grant execute on function comercial.emitir_factura_x(uuid, jsonb, jsonb, text, uuid, text, text, numeric, jsonb) to authenticated;
