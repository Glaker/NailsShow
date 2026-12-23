-- Propósito: cargar una factura Mayorista sin asignarle un pedido. Solo
--            descuenta del stock lo facturado, como las de Educadores y
--            Minorista: no libera reservas ni marca ningún pedido despachado.
-- Reglas:    RN-51 (sale primero de lotes despachables, vía
--            gmp.lote_despachable), RN-54 (los movimientos no se editan; la
--            factura se anula con anular_factura_venta). D-factura-sin-pedido-1.
-- Fecha:     2026-12-23
--
-- Antes la base exigía pedido para toda factura Mayorista
-- (facturas_x_mayorista_con_pedido, 20261124103700 y 20261211140000). Ahora un
-- pedido sigue implicando Mayorista, pero una Mayorista puede no tener pedido.
-- El depósito lo decide la factura (deposito_de_factura) y, si no lo dice, es
-- Berna, igual que para los otros canales sin pedido. La función es la vigente
-- (20261209120100) con un solo cambio: el control del canal.

alter table comercial.facturas_x
  drop constraint facturas_x_mayorista_con_pedido,
  add constraint facturas_x_mayorista_con_pedido
    check (comprobante = 'NOTA_CREDITO' or pedido_id is null or canal = 'MAYORISTA');

comment on column comercial.facturas_x.canal is
  'Por dónde salió: MAYORISTA (con pedido o, desde 2026-12-23, sin pedido), EDUCADORES o MINORISTA.';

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
  -- NUEVO (2026-12-23, D-factura-sin-pedido-1): también Mayorista sin pedido.
  if v_canal is null or v_canal not in ('MAYORISTA', 'EDUCADORES', 'MINORISTA') then
    raise exception 'El canal de la factura es Mayorista, Educadores o Minorista.'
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

  -- Sin pedido salen de Berna (pedido del 2026-11-18), salvo que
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

comment on function comercial.cargar_factura_venta(jsonb) is
  'Carga una factura de venta sin pedido: Mayorista (desde 2026-12-23, D-factura-sin-pedido-1), Educadores (J) o '
  'Minorista (C, B, X). Baja lo facturado del depósito que dice la factura o, si no lo dice, de Berna. Devuelve '
  'los SKU que quedaron en negativo para contarlos. p_factura: {numero, tipo, emisor_cuit, canal, fecha, cliente, '
  'total, renglones: [{codigo, descripcion, cantidad, precio_unitario, bonificacion_pct, subtotal}]}.';
