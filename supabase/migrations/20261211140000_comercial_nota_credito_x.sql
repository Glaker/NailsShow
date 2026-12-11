-- ---------------------------------------------------------------------------
-- Propósito : Nota de crédito X (pedido del 2026-12-11). Johana subió la
--             NC X 00100-00001335 y el sistema la tomaba como una factura:
--             habría descontado stock en vez de devolverlo.
--             · comercial.facturas_x.comprobante: FACTURA o NOTA_CREDITO.
--             · comercial.cargar_nota_credito_x(p_nota, p_deposito_id): guarda
--               la NC con sus renglones. Quien la carga elige (decisión del
--               codirector técnico, 2026-12-11):
--                 - la mercadería volvió: p_deposito_id = el depósito, y
--                   cada producto entra como ENTRADA_DEVOLUCION, sin lote;
--                 - es solo un ajuste de precio: p_deposito_id null, no se
--                   mueve stock.
--             · Una NC no va con pedido: el check de canal y pedido la exime.
--             · Se anula con la misma comercial.anular_factura_venta: revierte
--               sus movimientos, sean salidas o entradas.
-- Reglas    : RN-56 (lo cargado no se edita: se anula y se vuelve a cargar),
--             invariante 8 (el stock se corrige con movimientos).
-- Fecha     : 2026-12-11
-- ---------------------------------------------------------------------------
-- ponytail: el control de duplicados (constraint, índice normalizado,
-- fn_factura_no_repetida y factura_ya_cargada) sigue por emisor + tipo +
-- número, sin mirar el comprobante. Las NC tienen su propia numeración (van
-- por la 1335; las facturas X cargadas, por la 5800): chocan recién cuando
-- una NC llegue a un número de factura ya cargada. Ese día, sumar
-- `comprobante` a esos cuatro controles.

alter table comercial.facturas_x
  add column comprobante text not null default 'FACTURA'
    check (comprobante in ('FACTURA', 'NOTA_CREDITO')),
  drop constraint facturas_x_mayorista_con_pedido,
  add constraint facturas_x_mayorista_con_pedido
    check (comprobante = 'NOTA_CREDITO' or (canal = 'MAYORISTA') = (pedido_id is not null));
comment on column comercial.facturas_x.comprobante is
  'FACTURA o NOTA_CREDITO (2026-12-11). Una nota de crédito no descuenta: devuelve al stock si la mercadería volvió.';

create function comercial.cargar_nota_credito_x(p_nota jsonb, p_deposito_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_nota     uuid;
  v_dep      uuid := p_deposito_id;
  v_numero   text := nullif(btrim(p_nota ->> 'numero'), '');
  v_tipo     text := upper(coalesce(nullif(btrim(p_nota ->> 'tipo'), ''), 'X'));
  v_motivo   text;
  v_sin_catalogo text;
  r          record;
begin
  if not core.es_rol('DESPACHO', 'VENTAS', 'ADMINISTRACION', 'GERENCIA_PRODUCCION') then
    raise exception 'Cargar una nota de crédito es de Despacho, Ventas, Administración o Gerencia de Producción.'
      using errcode = 'insufficient_privilege';
  end if;
  if v_numero is null then
    raise exception 'Falta el número de la nota de crédito.' using errcode = 'check_violation';
  end if;
  if jsonb_array_length(coalesce(p_nota -> 'renglones', '[]'::jsonb)) = 0 then
    raise exception 'La nota de crédito no tiene renglones.' using errcode = 'check_violation';
  end if;
  if v_dep is not null and not exists (select 1 from gmp.depositos where id = v_dep and activo) then
    raise exception 'El depósito no existe o no está activo.' using errcode = 'check_violation';
  end if;
  -- Sin devolución no hay depósito que mover; la fila lo pide: Berna, como las ventas sin pedido.
  if v_dep is null then
    select id into v_dep from gmp.depositos where numero = 'BER' and activo;
  end if;
  v_motivo := format('Nota de crédito %s %s — %s', v_tipo, v_numero,
                     coalesce(nullif(btrim(p_nota ->> 'cliente'), ''), 'sin cliente'));

  insert into comercial.facturas_x
    (pdf_sha256, numero, fecha, pedido_id, deposito_id, cliente, total, tipo, emisor_cuit, canal, comprobante)
  values (nullif(p_nota ->> 'pdf_sha256', ''), v_numero,
          coalesce((p_nota ->> 'fecha')::date, comercial.hoy()), null, v_dep,
          nullif(btrim(p_nota ->> 'cliente'), ''), (p_nota ->> 'total')::numeric, v_tipo,
          coalesce(btrim(p_nota ->> 'emisor_cuit'), ''),
          case v_tipo when 'J' then 'EDUCADORES' when 'X' then 'MAYORISTA' else 'MINORISTA' end,
          'NOTA_CREDITO')
  returning id into v_nota;

  insert into comercial.facturas_x_renglones
    (factura_id, orden, codigo, producto_id, descripcion, cantidad, precio_unitario, bonificacion_pct, subtotal)
  select v_nota, x.ord::integer, btrim(x.e ->> 'codigo'),
         (select p.id from gmp.productos p
           where replace(upper(p.codigo_interno), ' ', '') = replace(upper(x.e ->> 'codigo'), ' ', '')
             and p.tercero_id is null
           limit 1),
         x.e ->> 'descripcion', (x.e ->> 'cantidad')::numeric, (x.e ->> 'precio_unitario')::numeric,
         (x.e ->> 'bonificacion_pct')::numeric, (x.e ->> 'subtotal')::numeric
    from jsonb_array_elements(p_nota -> 'renglones') with ordinality as x(e, ord);

  select string_agg(distinct codigo, ', ') into v_sin_catalogo
    from comercial.facturas_x_renglones where factura_id = v_nota and producto_id is null;

  if p_deposito_id is not null then
    for r in
      select producto_id, sum(cantidad) as cantidad
        from comercial.facturas_x_renglones
       where factura_id = v_nota and producto_id is not null and cantidad > 0
       group by producto_id
    loop
      insert into comercial.movimientos_pt
        (producto_id, deposito_id, tipo, cantidad, motivo, documento_tipo, documento_id)
      values (r.producto_id, v_dep, 'ENTRADA_DEVOLUCION', r.cantidad,
              v_motivo || ': la mercadería volvió', 'FACTURA_X', v_nota);
    end loop;
  end if;

  return jsonb_build_object('factura_id', v_nota, 'deposito_id', v_dep,
                            'devuelve', p_deposito_id is not null,
                            'negativos', '[]'::jsonb, 'sin_catalogo', v_sin_catalogo);
end;
$$;

comment on function comercial.cargar_nota_credito_x(jsonb, uuid) is
  '2026-12-11: carga una nota de crédito X. Con depósito, lo acreditado vuelve al stock (ENTRADA_DEVOLUCION); sin depósito, no mueve stock.';
revoke execute on function comercial.cargar_nota_credito_x(jsonb, uuid) from public, anon;
grant execute on function comercial.cargar_nota_credito_x(jsonb, uuid) to authenticated;
