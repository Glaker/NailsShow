-- Propósito: 1. factura A o B y recibo por un pago que no es de un pedido:
--               el cliente paga de más o antes de pedir;
--            2. el recibo se numera y guarda los datos del cliente, para darle
--               su comprobante en PDF;
--            3. la factura X sin pedido elige de qué depósito sale.
-- Reglas:    RN-54, RN-55 (numeración con la fila bloqueada), RN-56, RN-57.
--            D-pago-sin-pedido-1.
-- Fecha:     2026-12-30

create or replace function pg_temp.parchar(p_fn text, p_de text, p_a text)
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
  if v_n <> 1 then
    raise exception '% no es la esperada: «%» aparece % veces.', p_fn, p_de, v_n;
  end if;
  execute replace(v_def, p_de, p_a);
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. Factura por un pago sin pedido
-- ---------------------------------------------------------------------------
alter table comercial.facturas
  drop constraint facturas_con_pedido,
  add constraint facturas_con_pedido
    check (pedido_id is not null or factura_externa_id is not null or por_importe or factura_asociada_id is not null);
comment on constraint facturas_con_pedido on comercial.facturas is
  'D-pago-sin-pedido-1: sin pedido, solo por importe (y sus notas).';

-- Es un pago: baja la deuda y no mueve stock (D-deuda-por-x-1).
select pg_temp.parchar('comercial.fn_factura_es_pago()',
  $q$where p.id = new.pedido_id), false);$q$,
  $q$where p.id = new.pedido_id), new.pedido_id is null and new.por_importe);$q$);

select pg_temp.parchar('comercial.fn_factura_pedido_aprobado()',
  $q$  if new.comprobante <> 'FACTURA' then$q$,
  $q$  if new.comprobante <> 'FACTURA' or (new.pedido_id is null and new.por_importe) then$q$);

create function comercial.preparar_factura_pago(
  p_cliente_id uuid, p_emisor_id uuid, p_importe numeric, p_fecha date default null, p_otro_pago boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cliente comercial.clientes%rowtype;
  v_config  comercial.configuracion_fiscal%rowtype;
  v_f       comercial.facturas%rowtype;
  v_fecha   date := coalesce(p_fecha, comercial.hoy());
  v_athene  boolean;
  v_clase   text;
  v_punto   integer;
  v_debe    numeric;
  v_neto    numeric(16,2);
  v_iva     numeric(16,2);
  v_alic    jsonb := '[]'::jsonb;
begin
  if not core.es_rol('ADMINISTRACION', 'GERENCIA', 'GERENCIA_PRODUCCION', 'VENTAS') then
    raise exception 'Emitir facturas es de Administración, Gerencia, Gerencia de Producción o Ventas.'
      using errcode = 'insufficient_privilege';
  end if;
  if p_importe is null or p_importe <= 0 or p_importe <> round(p_importe, 2) then
    raise exception 'Poné cuánto pagó el cliente.' using errcode = 'check_violation';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('factura_pago|' || p_cliente_id::text, 0));
  select * into v_cliente from comercial.clientes where id = p_cliente_id;
  if not found or not v_cliente.activo then
    raise exception 'Elegí un cliente activo del padrón.' using errcode = 'check_violation';
  end if;
  select * into v_config from comercial.configuracion_fiscal where id = p_emisor_id and vigente;
  if not found then
    raise exception 'Ese emisor no está vigente.' using errcode = 'check_violation';
  end if;

  -- La que quedó en curso se termina antes de hacer otra.
  select * into v_f from comercial.facturas
   where cliente_id = p_cliente_id and pedido_id is null and por_importe and estado = 'PENDIENTE';
  if found then
    if v_f.cuit_emisor <> v_config.cuit_emisor or v_f.importe_total <> p_importe then
      raise exception 'Este cliente tiene una factura en curso por %: recargá la página y reintentala.', v_f.importe_total
        using errcode = 'check_violation';
    end if;
    return comercial.fn_factura_para_arca(v_f.id);
  end if;

  if v_fecha not between comercial.hoy() - 5 and comercial.hoy() then
    raise exception 'La fecha de la factura va del % al %: ARCA no acepta más de 5 días atrás.',
      to_char(comercial.hoy() - 5, 'DD/MM/YYYY'), to_char(comercial.hoy(), 'DD/MM/YYYY') using errcode = 'check_violation';
  end if;
  -- Un reintento o dos pantallas abiertas no facturan dos veces el mismo pago.
  if not coalesce(p_otro_pago, false)
     and exists (select 1 from comercial.facturas f
                  where f.cliente_id = p_cliente_id and f.pedido_id is null and f.por_importe and f.estado = 'AUTORIZADA'
                    and f.importe_total = p_importe and f.fecha >= comercial.hoy() - 5
                    and not exists (select 1 from comercial.facturas nc
                                     where nc.concepto = 'ANULACION' and nc.factura_asociada_id = f.id and nc.estado = 'AUTORIZADA')) then
    raise exception 'El cliente ya tiene una factura por ese importe en estos días. Si es otro pago, confirmalo.'
      using errcode = 'unique_violation';
  end if;

  -- La misma empresa que lleva concepto en preparar_factura (D-factura-concepto-1).
  v_athene := v_config.cuit_emisor = '30717978575';
  if not v_athene then
    -- Las demás facturan por producto. Sin pedido solo puede ser un anticipo, y con
    -- deuda no lo es: paga mercadería que ya se entregó.
    select s.saldo_x into v_debe from comercial.v_saldos_clientes s where s.cliente_id = p_cliente_id;
    if coalesce(v_debe, 0) > 0 then
      raise exception 'El cliente debe %: ese pago es de mercadería ya entregada, no un anticipo. Facturalo desde el pedido o cargá un recibo.',
        v_debe using errcode = 'check_violation';
    end if;
  end if;

  v_punto := comercial.punto_venta_de(v_config.id, 'MAYORISTA');
  v_clase := comercial.clase_factura(v_config.condicion_iva, v_cliente.condicion_iva);
  if exists (select 1 from comercial.facturas f
              where f.cuit_emisor = v_config.cuit_emisor and f.ambiente = v_config.ambiente and f.punto_venta = v_punto
                and f.codigo_arca = comercial.codigo_comprobante_arca(v_clase, 'FACTURA')
                and f.estado in ('AUTORIZADA', 'PENDIENTE') and f.fecha > v_fecha) then
    raise exception 'Ya hay una factura % de ese emisor con fecha posterior: elegí esa fecha o una más nueva.', v_clase
      using errcode = 'check_violation';
  end if;

  if v_clase = 'C' then
    v_neto := p_importe;
  else
    -- Todo lo que se vende va al 21 %.
    v_neto := round(p_importe / 1.21, 2);
    v_alic := jsonb_build_array(jsonb_build_object(
                'Id', comercial.alicuota_iva_arca(21), 'BaseImp', v_neto, 'Importe', p_importe - v_neto, 'alicuota', 21));
  end if;
  v_iva := p_importe - v_neto;

  insert into comercial.facturas (
    pedido_id, cliente_id, ambiente, cuit_emisor, tipo, codigo_arca, punto_venta, canal,
    receptor_doc_tipo, receptor_doc_numero, receptor_condicion_iva,
    importe_neto, importe_iva, importe_total, alicuotas, fecha, por_importe, concepto_impreso
  ) values (
    null, v_cliente.id, v_config.ambiente, v_config.cuit_emisor, v_clase,
    comercial.codigo_comprobante_arca(v_clase, 'FACTURA'), v_punto, 'MAYORISTA',
    comercial.tipo_documento_arca(v_cliente.tipo_documento), v_cliente.numero_documento,
    comercial.condicion_iva_arca(v_cliente.condicion_iva),
    v_neto, v_iva, p_importe, v_alic, v_fecha, true,
    case when v_athene then 'PRODUCTOS DE BELLEZA PARA UÑAS' else 'ANTICIPO A CUENTA DE MERCADERÍA' end
  ) returning * into v_f;
  return comercial.fn_factura_para_arca(v_f.id);
end;
$$;
comment on function comercial.preparar_factura_pago(uuid, uuid, numeric, date, boolean) is
  'D-pago-sin-pedido-1: factura por un pago del cliente que no es de un pedido.';
revoke all on function comercial.preparar_factura_pago(uuid, uuid, numeric, date, boolean) from public, anon;
grant execute on function comercial.preparar_factura_pago(uuid, uuid, numeric, date, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Recibo: con o sin pedido, numerado y con lo que va en el PDF
-- ---------------------------------------------------------------------------
alter table comercial.cobros_cliente
  add column numero_recibo text unique,
  add column receptor_datos jsonb,
  add column emisor_datos jsonb,
  drop constraint cobros_cliente_recibo_sin_cuenta,
  add constraint cobros_cliente_recibo_sin_cuenta
    check (cuenta_id is not null or coalesce(empresa, '') = 'X');
comment on column comercial.cobros_cliente.numero_recibo is
  'Correlativo interno del recibo (00102-…). Los anteriores al 2026-12-30 no tienen.';
comment on column comercial.cobros_cliente.receptor_datos is
  'El cliente como estaba al hacer el recibo: es lo que dice el PDF.';
comment on column comercial.cobros_cliente.emisor_datos is
  'Quien emite el recibo, el mismo de la factura X, como estaba ese día.';

insert into comercial.contadores_factura_x (punto_venta, ultimo) values (102, 0);

drop function comercial.registrar_recibo(uuid, numeric, date, text, boolean);
create function comercial.registrar_recibo(
  p_pedido_id uuid default null, p_importe numeric default null, p_fecha date default null, p_observacion text default null,
  p_fuera_del_saldo boolean default false, p_cliente_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p      comercial.pedidos%rowtype;
  v_c      comercial.clientes%rowtype;
  v_cli    uuid := p_cliente_id;
  v_id     uuid;
  v_n      integer;
  v_numero text;
  v_fecha  date := coalesce(p_fecha, comercial.hoy());
  v_antes  boolean;
begin
  if not core.es_rol('ADMINISTRACION', 'GERENCIA', 'GERENCIA_PRODUCCION', 'VENTAS') then
    raise exception 'Cargar un recibo es de Administración, Gerencia, Gerencia de Producción o Ventas.'
      using errcode = 'insufficient_privilege';
  end if;
  if p_importe is null or p_importe <= 0 or p_importe <> round(p_importe, 2) then
    raise exception 'Poné cuánto pagó el cliente.' using errcode = 'check_violation';
  end if;
  if v_fecha > comercial.hoy() then
    raise exception 'La fecha del recibo no puede ser futura.' using errcode = 'check_violation';
  end if;
  if (p_pedido_id is null) = (p_cliente_id is null) then
    raise exception 'El recibo va por un pedido o a la cuenta de un cliente.' using errcode = 'check_violation';
  end if;
  if p_pedido_id is not null then
    select * into v_p from comercial.pedidos where id = p_pedido_id;
    if not found or not v_p.es_venta or v_p.eliminado_en is not null then
      raise exception 'No es un pedido de venta vigente.' using errcode = 'check_violation';
    end if;
    v_cli := coalesce(v_p.cliente_id, comercial.cliente_por_nombre(v_p.cliente));
    if v_cli is null then
      raise exception 'El pedido % no tiene cliente del padrón: asignáselo para que el pago baje su deuda.', v_p.numero
        using errcode = 'check_violation';
    end if;
  end if;
  select * into v_c from comercial.clientes where id = v_cli;
  if not found then
    raise exception 'Elegí un cliente del padrón.' using errcode = 'check_violation';
  end if;
  v_antes := coalesce(v_fecha < (select s.fecha from comercial.v_arranque_cuenta s where s.cliente_id = v_cli), false);
  if v_antes and not coalesce(p_fuera_del_saldo, false) then
    raise exception 'Ese pago es anterior al saldo inicial del cliente. Si el saldo inicial no lo tenía descontado, marcalo y cargalo igual.' using errcode = 'check_violation';
  end if;

  -- RN-55: el número se toma con la fila bloqueada y en la misma transacción.
  select ultimo + 1 into v_n from comercial.contadores_factura_x where punto_venta = 102 for update;
  update comercial.contadores_factura_x set ultimo = v_n where punto_venta = 102;
  v_numero := '00102-' || lpad(v_n::text, 8, '0');

  insert into comercial.cobros_cliente (cliente_id, fecha, cuenta_id, medio, importe, referencia, observacion, deuda, empresa, pedido_id,
                                        fuera_del_saldo, numero_recibo, receptor_datos, emisor_datos)
  values (v_cli, v_fecha, null, 'OTRO', p_importe, coalesce('Pedido ' || v_p.numero, 'Recibo ' || v_numero),
          nullif(btrim(p_observacion), ''), 'X', 'X', p_pedido_id, v_antes, v_numero,
          jsonb_build_object('razon_social', v_c.razon_social, 'condicion_iva', v_c.condicion_iva, 'tipo_documento', v_c.tipo_documento,
                             'numero_documento', v_c.numero_documento, 'domicilio', v_c.domicilio, 'localidad', v_c.localidad,
                             'provincia', v_c.provincia),
          (select jsonb_build_object('razon_social', e.razon_social, 'cuit', e.cuit_emisor, 'condicion_iva', e.condicion_iva,
                                     'domicilio', e.domicilio, 'localidad', e.localidad, 'codigo_postal', e.codigo_postal,
                                     'provincia', e.provincia, 'iibb', e.iibb, 'inicio_actividades', e.inicio_actividades)
             from comercial.configuracion_fiscal e where e.cuit_emisor = '27309580597' order by e.creado_en desc limit 1))
  returning id into v_id;
  return jsonb_build_object('recibo_id', v_id, 'cliente_id', v_cli, 'numero', v_numero,
    'saldo', (select s.saldo_x from comercial.v_saldos_clientes s where s.cliente_id = v_cli));
end;
$$;
comment on function comercial.registrar_recibo(uuid, numeric, date, text, boolean, uuid) is
  'D-deuda-por-x-1, D-pago-sin-pedido-1: pago sin factura, de un pedido o a cuenta. Baja la deuda.';
revoke all on function comercial.registrar_recibo(uuid, numeric, date, text, boolean, uuid) from public, anon;
grant execute on function comercial.registrar_recibo(uuid, numeric, date, text, boolean, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Factura X sin pedido: de qué depósito sale
-- ---------------------------------------------------------------------------
select pg_temp.parchar('comercial.cargar_factura_venta(jsonb)',
  $q$  if v_dep is null then
    raise exception 'No existe el depósito de Berna (BER).';
  end if;$q$,
  $q$  if v_dep is null then
    raise exception 'No existe el depósito de Berna (BER).';
  end if;
  -- El elegido al emitirla en la app (D-pago-sin-pedido-1).
  if nullif(p_factura ->> 'deposito_id', '') is not null then
    select id into v_dep from gmp.depositos
     where id = (p_factura ->> 'deposito_id')::uuid and activo and numero in ('PTF', 'BER', 'C5');
    if not found then
      raise exception 'La factura sale de Fábrica, Berna o Calle 5.' using errcode = 'check_violation';
    end if;
  end if;$q$);

do $$
declare
  c_vieja constant regprocedure := 'comercial.emitir_factura_x(uuid,jsonb,jsonb,text,uuid,text,text,numeric,jsonb)';
  v_def   text := replace(pg_get_functiondef(c_vieja), E'\r', '');
  v_nueva text;
begin
  v_nueva := replace(v_def, 'p_bonificaciones jsonb DEFAULT NULL::jsonb)',
                            'p_bonificaciones jsonb DEFAULT NULL::jsonb, p_deposito_id uuid DEFAULT NULL::uuid)');
  v_nueva := replace(v_nueva, $q$'canal', case when p_pedido_id is null then p_canal else 'MAYORISTA' end);$q$,
                              $q$'canal', case when p_pedido_id is null then p_canal else 'MAYORISTA' end,
                                  'deposito_id', p_deposito_id);$q$);
  v_nueva := replace(v_nueva, $q$  if p_pedido_id is not null then
    -- El mismo candado$q$, $q$  if p_pedido_id is not null and p_deposito_id is not null then
    raise exception 'El depósito de un pedido se elige en el pedido.' using errcode = 'check_violation';
  end if;
  if p_pedido_id is not null then
    -- El mismo candado$q$);
  if (length(v_nueva) - length(replace(v_nueva, 'p_deposito_id', ''))) / length('p_deposito_id') <> 3 then
    raise exception 'emitir_factura_x no es la esperada.';
  end if;
  execute 'drop function ' || c_vieja::text;
  execute v_nueva;
end;
$$;
revoke all on function comercial.emitir_factura_x(uuid, jsonb, jsonb, text, uuid, text, text, numeric, jsonb, uuid) from public, anon;
grant execute on function comercial.emitir_factura_x(uuid, jsonb, jsonb, text, uuid, text, text, numeric, jsonb, uuid) to authenticated;
comment on function comercial.emitir_factura_x(uuid, jsonb, jsonb, text, uuid, text, text, numeric, jsonb, uuid) is
  'D-factura-x-app-1: emite una factura X. Sin pedido, se elige el depósito (D-pago-sin-pedido-1).';
