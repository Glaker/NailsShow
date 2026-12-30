-- Propósito: 1. la venta a consumidor final se paga en el momento: ni la
--               factura X ni la A o B mueven la cuenta del cliente;
--            2. con el comprobante de un pago, Nail Show factura lo que pagó el
--               cliente y no el total del pedido;
--            3. el recibo dice cómo se cobró: transferencia, depósito o efectivo;
--            4. toda factura dice de qué depósito sale: la X de un pedido también
--               lo elige, y la A o B lo lleva impreso.
-- Reglas:    RN-54, RN-56, RN-57. D-consumidor-final-1, D-nailshow-importe-1,
--            D-tipo-de-cobro-1, D-pago-sin-pedido-1.
-- Fecha:     2026-12-30

create or replace function pg_temp.parche(p_def text, p_de text, p_a text)
returns text
language plpgsql
as $$
declare
  v_def text := replace(p_def, E'\r', '');
  v_n   integer;
begin
  p_de := replace(p_de, E'\r', '');
  v_n  := (length(v_def) - length(replace(v_def, p_de, ''))) / length(p_de);
  if v_n <> 1 then
    raise exception 'No es la definición esperada: «%» aparece % veces.', p_de, v_n;
  end if;
  return replace(v_def, p_de, replace(p_a, E'\r', ''));
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. Consumidor final
-- ---------------------------------------------------------------------------
alter table comercial.facturas   add column consumidor_final boolean not null default false;
alter table comercial.facturas_x add column consumidor_final boolean not null default false;
comment on column comercial.facturas.consumidor_final is
  'D-consumidor-final-1: se pagó en el momento, no mueve la cuenta del cliente. La pone fn_factura_es_pago.';
comment on column comercial.facturas_x.consumidor_final is
  'D-consumidor-final-1: se pagó en el momento, no suma deuda. La pone fn_factura_es_pago.';

alter table comercial.facturas
  add column deposito_id uuid references gmp.depositos (id),
  add column deposito_impreso text;
create index facturas_deposito_idx on comercial.facturas (deposito_id);
comment on column comercial.facturas.deposito_id is
  'De qué depósito sale lo facturado. Informativo: el stock lo baja la factura X (D-deuda-por-x-1).';
comment on column comercial.facturas.deposito_impreso is
  'El depósito como sale en la hoja, con su número, tal como estaba al emitirla.';

-- Deja elegido el depósito de la factura que se está por preparar.
create function comercial.fn_fijar_deposito_factura(p_deposito_id uuid)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if p_deposito_id is not null
     and not exists (select 1 from gmp.depositos where id = p_deposito_id and activo and numero in ('PTF', 'BER', 'C5')) then
    raise exception 'La factura sale de Fábrica, Berna o Calle 5.' using errcode = 'check_violation';
  end if;
  perform set_config('comercial.deposito_factura', coalesce(p_deposito_id::text, ''), true);
end;
$$;
revoke all on function comercial.fn_fijar_deposito_factura(uuid) from public, anon, authenticated;

create function comercial.fn_pedido_consumidor_final(p_pedido_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select bool_or(m.final)
    from (select x.consumidor_final as final
            from comercial.facturas_x x
           where x.pedido_id = p_pedido_id and x.comprobante = 'FACTURA' and x.anulada_en is null and not x.es_pago
          union all
          select f.consumidor_final
            from comercial.facturas f
           where f.pedido_id = p_pedido_id and f.comprobante = 'FACTURA' and f.es_pago and f.estado in ('AUTORIZADA', 'PENDIENTE')
             and not exists (select 1 from comercial.facturas nc
                              where nc.concepto = 'ANULACION' and nc.factura_asociada_id = f.id and nc.estado = 'AUTORIZADA')
          union all
          select false
            from comercial.cobros_cliente k
           where k.pedido_id = p_pedido_id and k.anulado_en is null) m;
$$;
comment on function comercial.fn_pedido_consumidor_final(uuid) is
  'D-consumidor-final-1: un pedido va entero a la cuenta del cliente (false) o a consumidor final (true). Nulo: todavía no se definió.';
revoke all on function comercial.fn_pedido_consumidor_final(uuid) from public, anon;
grant execute on function comercial.fn_pedido_consumidor_final(uuid) to authenticated;

-- La marca la fija la base al insertar. Las notas llevan la de su factura.
do $$
declare
  v text := pg_get_functiondef('comercial.fn_factura_es_pago()'::regprocedure);
begin
  v := pg_temp.parche(v, $q$  if tg_table_name = 'facturas' then
$q$, $q$  if new.comprobante = 'FACTURA' then
    new.consumidor_final := coalesce(current_setting('comercial.consumidor_final', true), '') = '1';
    -- Lo que sigue del mismo pedido lleva la misma marca, también al corregirlo.
    if new.pedido_id is not null then
      new.consumidor_final := new.consumidor_final or coalesce(comercial.fn_pedido_consumidor_final(new.pedido_id), false);
    end if;
  elsif tg_table_name = 'facturas' then
    new.consumidor_final := coalesce((select f.consumidor_final from comercial.facturas f where f.id = new.factura_asociada_id), false);
  else
    new.consumidor_final := coalesce((select x.consumidor_final from comercial.facturas_x x where x.id = new.factura_x_asociada_id), false);
  end if;
  if tg_table_name = 'facturas' then
    if new.comprobante = 'FACTURA' then
      new.deposito_id := nullif(current_setting('comercial.deposito_factura', true), '')::uuid;
      new.deposito_impreso := (select concat_ws(' · ', (select h.numero from comercial.depositos_holistor h
                                                         where h.deposito_id = d.id and h.cuit_emisor is null order by h.numero limit 1), d.nombre)
                                 from gmp.depositos d where d.id = new.deposito_id);
    end if;
$q$);
  execute v;
end;
$$;

do $$
declare
  v text := pg_get_viewdef('comercial.v_cuenta_corriente_clientes'::regclass);
begin
  v := pg_temp.parche(v, $q$WHERE ((f.estado = 'AUTORIZADA'::comercial.estado_factura_enum)$q$,
                         $q$WHERE ((NOT f.consumidor_final) AND (f.estado = 'AUTORIZADA'::comercial.estado_factura_enum)$q$);
  v := pg_temp.parche(v, $q$WHERE (v.cliente_id IS NOT NULL)$q$,
                         $q$WHERE ((v.cliente_id IS NOT NULL) AND (NOT (EXISTS ( SELECT 1 FROM comercial.facturas_x cf
                                   WHERE ((cf.id = v.factura_x_id) AND cf.consumidor_final)))))$q$);
  -- 3. El recibo dice su tipo de cobro; los de antes no lo tienen.
  v := pg_temp.parche(v, $q$WHEN (k.cuenta_id IS NULL) THEN ''::text$q$,
                         $q$WHEN ((k.cuenta_id IS NULL) AND (k.medio = 'OTRO'::comercial.medio_pago_enum)) THEN ''::text$q$);
  execute 'create or replace view comercial.v_cuenta_corriente_clientes with (security_invoker = true) as ' || v;
end;
$$;

do $$
declare
  c_vieja constant regprocedure := 'comercial.emitir_factura_x(uuid,jsonb,jsonb,text,uuid,text,text,numeric,jsonb,uuid)';
  v text := pg_get_functiondef(c_vieja);
begin
  v := pg_temp.parche(v, 'p_deposito_id uuid DEFAULT NULL::uuid)',
                         'p_deposito_id uuid DEFAULT NULL::uuid, p_consumidor_final boolean DEFAULT false)');
  -- 4. El depósito elegido vale también con pedido.
  v := pg_temp.parche(v, $q$  if p_pedido_id is not null and p_deposito_id is not null then
    raise exception 'El depósito de un pedido se elige en el pedido.' using errcode = 'check_violation';
  end if;
$q$, '');
  v := pg_temp.parche(v, $q$  v_res := case when p_pedido_id is null then$q$,
                         $q$  if p_consumidor_final and p_pedido_id is not null and not comercial.fn_pedido_consumidor_final(p_pedido_id) then
    raise exception 'Este pedido ya tiene ventas o pagos en la cuenta del cliente: no puede salir como consumidor final.'
      using errcode = 'check_violation';
  end if;
  perform set_config('comercial.consumidor_final', case when p_consumidor_final then '1' else '' end, true);
  v_res := case when p_pedido_id is null then$q$);
  v := pg_temp.parche(v, $q$  insert into comercial.facturas_x_emitidas ($q$,
                         $q$  perform set_config('comercial.consumidor_final', '', true);

  insert into comercial.facturas_x_emitidas ($q$);
  execute 'drop function ' || c_vieja::text;
  execute v;
end;
$$;
do $$
declare
  v text := pg_get_functiondef('comercial.cargar_factura_x(uuid,jsonb)'::regprocedure);
begin
  v := pg_temp.parche(v, $q$  v_dep := comercial.deposito_de_factura(p_factura, comercial.deposito_de_venta(p_pedido_id));
$q$, $q$  v_dep := comercial.deposito_de_factura(p_factura, comercial.deposito_de_venta(p_pedido_id));
  -- El elegido al emitirla en la app. Lo reservado en otro depósito queda libre al final.
  if nullif(p_factura ->> 'deposito_id', '') is not null then
    select id into v_dep from gmp.depositos
     where id = (p_factura ->> 'deposito_id')::uuid and activo and numero in ('PTF', 'BER', 'C5');
    if not found then
      raise exception 'La factura sale de Fábrica, Berna o Calle 5.' using errcode = 'check_violation';
    end if;
  end if;
$q$);
  execute v;
end;
$$;
revoke all on function comercial.emitir_factura_x(uuid, jsonb, jsonb, text, uuid, text, text, numeric, jsonb, uuid, boolean) from public, anon;
grant execute on function comercial.emitir_factura_x(uuid, jsonb, jsonb, text, uuid, text, text, numeric, jsonb, uuid, boolean) to authenticated;
comment on function comercial.emitir_factura_x(uuid, jsonb, jsonb, text, uuid, text, text, numeric, jsonb, uuid, boolean) is
  'D-factura-x-app-1: emite una factura X. A consumidor final baja el stock y no suma deuda (D-consumidor-final-1).';

do $$
declare
  c_vieja constant regprocedure := 'comercial.preparar_factura_pago(uuid,uuid,numeric,date,boolean)';
  v text := pg_get_functiondef(c_vieja);
begin
  v := pg_temp.parche(v, 'p_otro_pago boolean DEFAULT false)',
                         'p_otro_pago boolean DEFAULT false, p_consumidor_final boolean DEFAULT false, p_deposito_id uuid DEFAULT NULL::uuid)');
  v := pg_temp.parche(v, 'if v_f.cuit_emisor <> v_config.cuit_emisor or v_f.importe_total <> p_importe then',
                         'if v_f.cuit_emisor <> v_config.cuit_emisor or v_f.importe_total <> p_importe
       or (p_consumidor_final and not v_f.consumidor_final) then');
  v := pg_temp.parche(v, $q$  if not v_athene then
$q$, $q$  if p_consumidor_final and not v_athene then
    raise exception 'La venta a consumidor final por importe va por Athene.' using errcode = 'check_violation';
  end if;
  if not v_athene then
$q$);
  v := pg_temp.parche(v, $q$  insert into comercial.facturas ($q$,
                         $q$  perform set_config('comercial.consumidor_final', case when p_consumidor_final then '1' else '' end, true);
  perform comercial.fn_fijar_deposito_factura(p_deposito_id);
  insert into comercial.facturas ($q$);
  execute 'drop function ' || c_vieja::text;
  execute v;
end;
$$;
revoke all on function comercial.preparar_factura_pago(uuid, uuid, numeric, date, boolean, boolean, uuid) from public, anon;
grant execute on function comercial.preparar_factura_pago(uuid, uuid, numeric, date, boolean, boolean, uuid) to authenticated;
comment on function comercial.preparar_factura_pago(uuid, uuid, numeric, date, boolean, boolean, uuid) is
  'D-pago-sin-pedido-1: factura por un pago del cliente que no es de un pedido, o por una venta a consumidor final (D-consumidor-final-1).';

-- ---------------------------------------------------------------------------
-- 2. Nail Show también factura por lo que pagó el cliente
-- ---------------------------------------------------------------------------
do $$
declare
  c_vieja constant regprocedure := 'comercial.preparar_factura_venta(uuid,uuid,jsonb,date,numeric,boolean)';
  v text := pg_get_functiondef(c_vieja);
begin
  v := pg_temp.parche(v, 'p_otro_pago boolean DEFAULT false)',
                         'p_otro_pago boolean DEFAULT false, p_consumidor_final boolean DEFAULT false, p_deposito_id uuid DEFAULT NULL::uuid)');
  v := pg_temp.parche(v, $q$  v_fecha     date;
$q$, $q$  v_fecha     date;
  v_cuit      text;
  v_no        text;
$q$);
  v := pg_temp.parche(v, $q$where f.id = v_pendiente and f.por_importe and f.importe_total = p_importe)$q$,
                         $q$where f.id = v_pendiente and f.por_importe and f.importe_total = p_importe
                         and (f.consumidor_final or not p_consumidor_final))$q$);
  v := pg_temp.parche(v, $q$          -- La misma empresa que lleva concepto en preparar_factura (D-factura-concepto-1).
          or not exists (select 1 from comercial.configuracion_fiscal c
                          where c.id = p_emisor_id and c.vigente and c.cuit_emisor = '30717978575') then
      raise exception 'Esa empresa factura por productos: elegí las cantidades.' using errcode = 'check_violation';$q$,
  $q$          or not exists (select 1 from comercial.configuracion_fiscal c where c.id = p_emisor_id and c.vigente) then
      raise exception 'Por importe se factura un pedido de venta, a nombre de una empresa vigente.' using errcode = 'check_violation';$q$);
  v := pg_temp.parche(v, $q$  -- Siempre, también vacío: no queda el de otra llamada de la misma transacción.
$q$, $q$  if p_importe is not null and v_pendiente is null then
    -- Athene factura por concepto. Las demás, por importe, siguen facturando solo
    -- pedidos de productos que tienen habilitados (D-nailshow-importe-1).
    select c.cuit_emisor into v_cuit from comercial.configuracion_fiscal c where c.id = p_emisor_id and c.cuit_emisor <> '30717978575';
    if v_cuit is not null then
      perform comercial.fn_validar_productos_factura(p_pedido_id, v_cuit);
      -- El importe es de todo el pedido: cuentan lo pedido y lo que ya salió.
      select string_agg(p.codigo_interno, ', ' order by p.codigo_interno) into v_no
        from gmp.productos p
       where not comercial.fn_puede_facturar(v_cuit, p.id)
         and (p.id in (select r.producto_id from comercial.renglones_por_facturar(p_pedido_id) r where r.pedido > 0)
              or p.id in (select e.producto_id from comercial.fn_entregado_x(p_pedido_id) e where e.cantidad > 0));
      if v_no is not null then
        raise exception 'Esa empresa no puede facturar: %. Cargá el pago con un recibo o por Athene.', v_no using errcode = 'check_violation';
      end if;
    end if;
    if p_consumidor_final and not comercial.fn_pedido_consumidor_final(p_pedido_id) then
      raise exception 'Este pedido ya tiene ventas o pagos en la cuenta del cliente: no puede salir como consumidor final.'
        using errcode = 'check_violation';
    end if;
  end if;
  perform set_config('comercial.consumidor_final', case when p_consumidor_final then '1' else '' end, true);
  perform comercial.fn_fijar_deposito_factura(p_deposito_id);
  -- Siempre, también vacío: no queda el de otra llamada de la misma transacción.
$q$);
  execute 'drop function ' || c_vieja::text;
  execute v;

  v := pg_get_functiondef('comercial.preparar_factura(uuid,uuid)'::regprocedure);
  v := pg_temp.parche(v, $q$    perform comercial.fn_validar_productos_factura(p_pedido_id, v_config.cuit_emisor);
$q$, $q$    perform comercial.fn_validar_productos_factura(p_pedido_id, v_config.cuit_emisor);
    if exists (select 1 from comercial.facturas f
                where f.pedido_id = p_pedido_id and f.por_importe and f.estado = 'AUTORIZADA' and f.cuit_emisor = v_config.cuit_emisor
                  and not exists (select 1 from comercial.facturas nc
                                   where nc.concepto = 'ANULACION' and nc.factura_asociada_id = f.id and nc.estado = 'AUTORIZADA')) then
      raise exception 'Esa empresa ya facturó pagos de este pedido por importe: lo que falta también va por importe.'
        using errcode = 'check_violation';
    end if;
$q$);
  v := pg_temp.parche(v, $q$then 'PRODUCTOS DE BELLEZA PARA UÑAS' end$q$,
                         $q$then 'PRODUCTOS DE BELLEZA PARA UÑAS'
         when v_importe is not null then 'PAGO A CUENTA DE MERCADERÍA, PEDIDO ' || v_pedido.numero end$q$);
  execute v;
end;
$$;
revoke all on function comercial.preparar_factura_venta(uuid, uuid, jsonb, date, numeric, boolean, boolean, uuid) from public, anon;
grant execute on function comercial.preparar_factura_venta(uuid, uuid, jsonb, date, numeric, boolean, boolean, uuid) to authenticated;
comment on function comercial.preparar_factura_venta(uuid, uuid, jsonb, date, numeric, boolean, boolean, uuid) is
  'Factura A o B de un pedido de venta: por cantidades, o por lo que pagó el cliente (D-factura-por-importe-1, D-nailshow-importe-1).';

-- ---------------------------------------------------------------------------
-- 3. Tipo de cobro del recibo
-- ---------------------------------------------------------------------------
-- Depósito de efectivo hecho en el banco, distinto de una transferencia.
alter type comercial.medio_pago_enum add value if not exists 'DEPOSITO';

do $$
declare
  c_recibo constant regprocedure := 'comercial.registrar_recibo(uuid,numeric,date,text,boolean,uuid)';
  c_de     constant regprocedure := 'comercial.recibo_de_comprobante(uuid,text,boolean)';
  v text := pg_get_functiondef(c_recibo);
begin
  v := pg_temp.parche(v, 'p_cliente_id uuid DEFAULT NULL::uuid)', 'p_cliente_id uuid DEFAULT NULL::uuid, p_medio text DEFAULT NULL::text)');
  v := pg_temp.parche(v, $q$  if v_fecha > comercial.hoy() then$q$,
  $q$  if p_medio not in ('TRANSFERENCIA', 'DEPOSITO', 'EFECTIVO') then
    raise exception 'El recibo es por transferencia, depósito o efectivo.' using errcode = 'check_violation';
  end if;
  if p_pedido_id is not null and comercial.fn_pedido_consumidor_final(p_pedido_id) then
    raise exception 'Ese pedido se vendió a consumidor final: ya está pago y no tiene deuda para bajar.' using errcode = 'check_violation';
  end if;
  if v_fecha > comercial.hoy() then$q$);
  v := pg_temp.parche(v, $q$null, 'OTRO', p_importe$q$, $q$null, coalesce(p_medio, 'OTRO')::comercial.medio_pago_enum, p_importe$q$);
  execute 'drop function ' || c_recibo::text;
  execute v;

  v := pg_get_functiondef(c_de);
  v := pg_temp.parche(v, 'p_fuera_del_saldo boolean DEFAULT false)', 'p_fuera_del_saldo boolean DEFAULT false, p_medio text DEFAULT NULL::text)');
  v := pg_temp.parche(v, 'p_observacion, p_fuera_del_saldo);', 'p_observacion, p_fuera_del_saldo, null, p_medio);');
  execute 'drop function ' || c_de::text;
  execute v;
end;
$$;
revoke all on function comercial.registrar_recibo(uuid, numeric, date, text, boolean, uuid, text) from public, anon;
grant execute on function comercial.registrar_recibo(uuid, numeric, date, text, boolean, uuid, text) to authenticated;
comment on function comercial.registrar_recibo(uuid, numeric, date, text, boolean, uuid, text) is
  'D-deuda-por-x-1, D-pago-sin-pedido-1, D-tipo-de-cobro-1: pago sin factura, de un pedido o a cuenta. Baja la deuda.';
revoke all on function comercial.recibo_de_comprobante(uuid, text, boolean, text) from public, anon;
grant execute on function comercial.recibo_de_comprobante(uuid, text, boolean, text) to authenticated;
comment on function comercial.recibo_de_comprobante(uuid, text, boolean, text) is
  'D-comprobante-pago-1: el recibo de un comprobante verificado, con su tipo de cobro (D-tipo-de-cobro-1).';
