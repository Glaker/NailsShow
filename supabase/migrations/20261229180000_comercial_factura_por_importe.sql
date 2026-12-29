-- Propósito: 1. la A o B de quien factura por concepto (Athene) se hace por el
--               importe que pagó el cliente, sin productos, y puede haber una
--               por cada pago del pedido;
--            2. un recibo anterior al saldo inicial se puede cargar con su fecha
--               si quien lo carga confirma que ese pago no estaba en el saldo.
-- Reglas:    RN-55, RN-56 (la autorizada no cambia), RN-57.
--            D-factura-por-importe-1, D-recibo-fuera-del-saldo-1.
-- Fecha:     2026-12-29

create or replace function pg_temp.parchar(p_fn text, p_de text, p_a text, p_veces integer)
returns void
language plpgsql
as $$
declare
  v_def text := replace(pg_get_functiondef(p_fn::regprocedure), E'\r', '');
  v_n   integer;
begin
  p_de := replace(p_de, E'\r', '');
  p_a  := replace(p_a, E'\r', '');
  v_n  := (length(v_def) - length(replace(v_def, p_de, ''))) / length(p_de);
  if v_n <> p_veces then
    raise exception '% no es la esperada: «%» aparece % veces y no %.', p_fn, p_de, v_n, p_veces;
  end if;
  execute replace(v_def, p_de, p_a);
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. Factura por importe
-- ---------------------------------------------------------------------------
alter table comercial.facturas
  add column por_importe boolean not null default false,
  add constraint facturas_por_importe
    check (not por_importe or (comprobante = 'FACTURA' and concepto_impreso is not null));
comment on column comercial.facturas.por_importe is
  'D-factura-por-importe-1: es por lo que pagó el cliente, con un solo concepto y sin renglones de producto.';

-- Sin productos no hay renglones que copiar.
select pg_temp.parchar('comercial.fn_factura_renglones()',
  $q$  if new.comprobante <> 'FACTURA' then$q$,
  $q$  if new.por_importe then
    return new;
  end if;
  if new.comprobante <> 'FACTURA' then$q$, 1);

-- No dice qué productos lleva: no traba cambiarlos ni se compara con lo entregado.
select pg_temp.parchar('comercial.fn_exigir_pedido_sin_factura(uuid)',
  $q$where f.pedido_id = p_pedido_id and f.comprobante = 'FACTURA'$q$,
  $q$where f.pedido_id = p_pedido_id and f.comprobante = 'FACTURA' and not f.por_importe$q$, 1);
select pg_temp.parchar('comercial.diferencias_factura(uuid)',
  $q$and f.estado = 'AUTORIZADA' and f.es_pago$q$,
  $q$and f.estado = 'AUTORIZADA' and f.es_pago and not f.por_importe$q$, 1);

select pg_temp.parchar('comercial.preparar_factura(uuid,uuid)',
  $q$  v_alic     jsonb;
begin$q$,
  $q$  v_alic     jsonb;
  -- Lo fija preparar_factura_venta, que lo valida.
  v_importe  numeric(16,2) := nullif(current_setting('comercial.importe_factura', true), '')::numeric;
begin$q$, 1);
-- Una por cada pago: las que van por importe no se estorban ni frenan a la de productos.
select pg_temp.parchar('comercial.preparar_factura(uuid,uuid)',
  $q$  if exists (
       select 1 from comercial.facturas f
        where f.pedido_id = p_pedido_id and f.comprobante = 'FACTURA' and f.estado = 'AUTORIZADA'$q$,
  $q$  if v_importe is null and exists (
       select 1 from comercial.facturas f
        where f.pedido_id = p_pedido_id and f.comprobante = 'FACTURA' and f.estado = 'AUTORIZADA' and not f.por_importe$q$, 1);
select pg_temp.parchar('comercial.preparar_factura(uuid,uuid)',
  $q$  if v_pedido.es_venta then
    -- También sin pasar$q$,
  $q$  if v_pedido.es_venta and v_importe is null then
    -- También sin pasar$q$, 1);
select pg_temp.parchar('comercial.preparar_factura(uuid,uuid)',
  $q$  if coalesce(v_neto, 0) <= 0 then$q$,
  $q$  if v_importe is not null then
    -- Todo lo que se vende va al 21 %.
    v_neto := round(v_importe / 1.21, 2);
    v_iva  := v_importe - v_neto;
    v_alic := jsonb_build_array(jsonb_build_object(
                'Id', comercial.alicuota_iva_arca(21), 'BaseImp', v_neto, 'Importe', v_iva, 'alicuota', 21));
  end if;

  if coalesce(v_neto, 0) <= 0 then$q$, 1);
select pg_temp.parchar('comercial.preparar_factura(uuid,uuid)',
  $q$alicuotas, fecha, concepto_impreso$q$, $q$alicuotas, fecha, por_importe, concepto_impreso$q$, 1);
select pg_temp.parchar('comercial.preparar_factura(uuid,uuid)',
  $q$'')::date, comercial.hoy()),
    -- Athene$q$,
  $q$'')::date, comercial.hoy()), v_importe is not null,
    -- Athene$q$, 1);

-- preparar_factura_venta con el importe. Cambia la firma: la anterior se va.
do $do$
declare
  v_def text := replace(pg_get_functiondef('comercial.preparar_factura_venta(uuid,uuid,jsonb,date)'::regprocedure), E'\r', '');
  v_par text[];
begin
  foreach v_par slice 1 in array array[
    ['p_fecha date DEFAULT NULL::date)', 'p_fecha date DEFAULT NULL::date, p_importe numeric DEFAULT NULL::numeric, p_otro_pago boolean DEFAULT false)'],
    ['  if p_cantidades is not null then',
     $q$  if p_importe is not null then
    if p_cantidades is not null then
      raise exception 'La factura va por importe o por productos, no por las dos cosas.' using errcode = 'check_violation';
    end if;
    if p_importe <= 0 or p_importe <> round(p_importe, 2) then
      raise exception 'Poné cuánto pagó el cliente.' using errcode = 'check_violation';
    end if;
    if v_pendiente is not null then
      if not exists (select 1 from comercial.facturas f
                      where f.id = v_pendiente and f.por_importe and f.importe_total = p_importe) then
        raise exception 'Ya hay una factura en curso con otro importe: recargá la página y tocá «Reintentar emisión».'
          using errcode = 'check_violation';
      end if;
    elsif not exists (select 1 from comercial.pedidos p where p.id = p_pedido_id and p.es_venta)
          -- La misma empresa que lleva concepto en preparar_factura (D-factura-concepto-1).
          or not exists (select 1 from comercial.configuracion_fiscal c
                          where c.id = p_emisor_id and c.vigente and c.cuit_emisor = '30717978575') then
      raise exception 'Esa empresa factura por productos: elegí las cantidades.' using errcode = 'check_violation';
    -- Un reintento o dos pantallas abiertas no facturan dos veces el mismo pago.
    elsif not coalesce(p_otro_pago, false)
          and exists (select 1 from comercial.facturas f
                       where f.pedido_id = p_pedido_id and f.por_importe and f.estado = 'AUTORIZADA' and f.importe_total = p_importe
                         and not exists (select 1 from comercial.facturas nc
                                          where nc.concepto = 'ANULACION' and nc.factura_asociada_id = f.id and nc.estado = 'AUTORIZADA')) then
      raise exception 'El pedido ya tiene una factura por ese importe. Si es otro pago, recargá la página y confirmalo.'
        using errcode = 'unique_violation';
    end if;
  end if;
  -- Siempre, también vacío: no queda el de otra llamada de la misma transacción.
  perform set_config('comercial.importe_factura', coalesce(p_importe::text, ''), true);
  if p_cantidades is not null then$q$]
  ] loop
    if (length(v_def) - length(replace(v_def, v_par[1], ''))) <> length(v_par[1]) then
      raise exception 'comercial.preparar_factura_venta no es la esperada: %', v_par[1];
    end if;
    v_def := replace(v_def, v_par[1], v_par[2]);
  end loop;
  drop function comercial.preparar_factura_venta(uuid, uuid, jsonb, date);
  execute v_def;
end;
$do$;
comment on function comercial.preparar_factura_venta(uuid, uuid, jsonb, date, numeric, boolean) is
  'preparar_factura con las cantidades elegidas, {producto_id: cantidad} (lo que no figura no se factura), o con el importe que pagó el cliente si la empresa factura por concepto; y la fecha: sin ella, hoy.';
revoke execute on function comercial.preparar_factura_venta(uuid, uuid, jsonb, date, numeric, boolean) from public, anon;
grant execute on function comercial.preparar_factura_venta(uuid, uuid, jsonb, date, numeric, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Recibo anterior al saldo inicial
-- ---------------------------------------------------------------------------
alter table comercial.cobros_cliente
  add column fuera_del_saldo boolean not null default false,
  add constraint cobros_cliente_fuera_del_saldo check (not fuera_del_saldo or cuenta_id is null);
comment on column comercial.cobros_cliente.fuera_del_saldo is
  'D-recibo-fuera-del-saldo-1: es anterior al saldo inicial y quien lo cargó confirmó que ese saldo no lo tenía descontado. Baja la deuda igual.';

do $do$
declare
  v_def text := replace(pg_get_functiondef('comercial.registrar_recibo(uuid,numeric,date,text)'::regprocedure), E'\r', '');
  v_par text[];
begin
  foreach v_par slice 1 in array array[
    ['p_observacion text DEFAULT NULL::text)', 'p_observacion text DEFAULT NULL::text, p_fuera_del_saldo boolean DEFAULT false)'],
    ['  v_fecha date := coalesce(p_fecha, comercial.hoy());', $q$  v_fecha date := coalesce(p_fecha, comercial.hoy());
  v_antes boolean;$q$],
    [$q$  if v_fecha < (select s.fecha from comercial.v_arranque_cuenta s where s.cliente_id = v_cli) then
    raise exception 'Ese pago es anterior al saldo inicial del cliente: ya está contado ahí.'$q$,
     $q$  v_antes := coalesce(v_fecha < (select s.fecha from comercial.v_arranque_cuenta s where s.cliente_id = v_cli), false);
  if v_antes and not coalesce(p_fuera_del_saldo, false) then
    raise exception 'Ese pago es anterior al saldo inicial del cliente. Si el saldo inicial no lo tenía descontado, marcalo y cargalo igual.'$q$],
    ['deuda, empresa, pedido_id)', 'deuda, empresa, pedido_id, fuera_del_saldo)'],
    [$q$'X', 'X', p_pedido_id)$q$, $q$'X', 'X', p_pedido_id, v_antes)$q$]
  ] loop
    if (length(v_def) - length(replace(v_def, v_par[1], ''))) <> length(v_par[1]) then
      raise exception 'comercial.registrar_recibo no es la esperada: %', v_par[1];
    end if;
    v_def := replace(v_def, v_par[1], v_par[2]);
  end loop;
  drop function comercial.registrar_recibo(uuid, numeric, date, text);
  execute v_def;

  -- La cuenta corriente lo cuenta aunque sea anterior. Un saldo inicial cargado
  -- después reemplaza a todo lo de antes, también a este recibo.
  v_def := pg_get_viewdef('comercial.v_cuenta_corriente_clientes'::regclass);
  v_par := array['(k.fecha >= s.fecha)', $q$(k.fecha >= s.fecha) OR (k.fuera_del_saldo AND k.registrado_en >= (
    select max(i.registrado_en) from comercial.saldos_iniciales i where i.cliente_id = k.cliente_id and i.anulado_en is null))$q$];
  if (length(v_def) - length(replace(v_def, v_par[1], ''))) <> length(v_par[1]) then
    raise exception 'v_cuenta_corriente_clientes no es la esperada.';
  end if;
  execute 'create or replace view comercial.v_cuenta_corriente_clientes with (security_invoker = true) as '
          || replace(v_def, v_par[1], v_par[2]);
end;
$do$;
comment on function comercial.registrar_recibo(uuid, numeric, date, text, boolean) is
  'D-deuda-por-x-1: el cliente pagó. Solo baja su deuda X: sin PDF, sin ARCA, sin stock y sin Tesorería. Anterior al saldo inicial, solo confirmando que ese saldo no lo tenía. Se anula con anular_cobro_cliente.';
revoke execute on function comercial.registrar_recibo(uuid, numeric, date, text, boolean) from public, anon;
grant execute on function comercial.registrar_recibo(uuid, numeric, date, text, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. La lista de Ventas muestra la factura de productos antes que las de pago
-- ---------------------------------------------------------------------------
do $do$
declare
  v_def text := pg_get_viewdef('comercial.v_ventas'::regclass);
  v_n   integer;
begin
  v_n := (length(v_def) - length(replace(v_def, 'ORDER BY f_1.pedido_id, f_1.creado_en DESC', ''))) / length('ORDER BY f_1.pedido_id, f_1.creado_en DESC');
  if v_n <> 1 then
    raise exception 'v_ventas no es la esperada.';
  end if;
  execute 'create or replace view comercial.v_ventas with (security_invoker = true) as '
          || replace(v_def, 'ORDER BY f_1.pedido_id, f_1.creado_en DESC', 'ORDER BY f_1.pedido_id, f_1.por_importe, f_1.creado_en DESC');
end;
$do$;
