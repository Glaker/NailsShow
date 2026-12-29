-- Propósito: qué hace cada comprobante de venta, desde hoy (pedido del
--            2026-12-29): la factura X sube la deuda y baja el stock; la A y la
--            B bajan la deuda y no mueven stock; el recibo solo baja la deuda.
-- Reglas:    RN-54 (el stock sale con la X, que es la que despacha), RN-56 (nada
--            emitido se edita), RN-51 y RN-52 sin cambios. D-deuda-por-x-1.
-- Fecha:     2026-12-29
--
-- Desde hoy: lo ya cargado queda como estaba (es_pago = false). No hay facturas
-- electrónicas anteriores; sí A/B cargadas de Holistor, que bajaron el stock y
-- siguen sumando.
--
-- «Desde hoy» es la fecha del comprobante, no la de carga.
--
-- La regla nombra la A y la B: una C o una J cargada sigue siendo una venta.
--
-- La deuda la hace la X, así que lo que la baja va a la cuenta X. Un pedido que
-- no es de venta (fabricación para un tercero) no lleva X: su A/B sigue sumando.

-- ---------------------------------------------------------------------------
-- 1. Qué A/B cuenta como pago
-- ---------------------------------------------------------------------------
alter table comercial.facturas   add column es_pago boolean not null default false;
alter table comercial.facturas_x add column es_pago boolean not null default false;
comment on column comercial.facturas.es_pago is
  'D-deuda-por-x-1: baja la deuda del cliente y no mueve stock. Lo pone la base; una nota sigue a su factura.';
comment on column comercial.facturas_x.es_pago is
  'D-deuda-por-x-1: A o B cargada que baja la deuda del cliente y no mueve stock. Lo pone la base.';

create function comercial.fn_factura_es_pago()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_table_name = 'facturas' then
    if new.comprobante = 'FACTURA' then
      new.es_pago := coalesce((select p.es_venta from comercial.pedidos p where p.id = new.pedido_id), false);
    else
      new.es_pago := coalesce((select f.es_pago from comercial.facturas f where f.id = new.factura_asociada_id), false);
    end if;
  elsif new.comprobante = 'FACTURA' then
    -- Al corregir una de antes, la nueva sigue haciendo lo mismo que la vieja.
    new.es_pago := new.tipo in ('A', 'B') and new.fecha >= date '2026-12-29'
                   and coalesce(current_setting('comercial.factura_como_antes', true), '') <> '1';
  elsif new.factura_x_asociada_id is null then
    -- Nota cargada desde un PDF: no dice de qué factura es; va por letra y fecha.
    new.es_pago := new.tipo in ('A', 'B') and new.fecha >= date '2026-12-29';
  else
    new.es_pago := coalesce((select x.es_pago from comercial.facturas_x x where x.id = new.factura_x_asociada_id), false);
  end if;
  return new;
end;
$$;
revoke execute on function comercial.fn_factura_es_pago() from public, anon, authenticated;
create trigger trg_factura_es_pago before insert on comercial.facturas
  for each row execute function comercial.fn_factura_es_pago();
create trigger trg_facturas_x_es_pago before insert on comercial.facturas_x
  for each row execute function comercial.fn_factura_es_pago();

-- La A/B autorizada ya no baja stock, ni su nota lo devuelve.
drop trigger trg_facturas_autorizada_stock on comercial.facturas;
create trigger trg_facturas_autorizada_stock after update of estado on comercial.facturas
  for each row when (new.estado = 'AUTORIZADA' and old.estado <> 'AUTORIZADA'
                     and new.ambiente = 'PRODUCCION' and not new.es_pago)
  execute function comercial.fn_factura_autorizada_stock();

-- ---------------------------------------------------------------------------
-- 2. Las funciones que daban por hecho que la A/B era la venta
-- ---------------------------------------------------------------------------
create function pg_temp.parchar(p_fn text, p_de text, p_a text, p_veces integer)
returns void
language plpgsql
as $$
declare
  v_def text := pg_get_functiondef(p_fn::regprocedure);
  v_n   integer := (length(v_def) - length(replace(v_def, p_de, ''))) / length(p_de);
begin
  if v_n <> p_veces then
    raise exception '% no es la esperada: «%» aparece % veces y no %.', p_fn, p_de, v_n, p_veces;
  end if;
  execute replace(v_def, p_de, p_a);
end;
$$;

-- La X no deja de ser la venta porque haya una A/B: son la deuda y el pago.
select pg_temp.parchar('comercial.factura_x_reemplazada_por(uuid)',
  $q$and f.ambiente = 'PRODUCCION' and f.comprobante = 'FACTURA' and f.estado = 'AUTORIZADA'$q$,
  $q$and f.ambiente = 'PRODUCCION' and f.comprobante = 'FACTURA' and f.estado = 'AUTORIZADA' and not f.es_pago$q$, 1);
select pg_temp.parchar('comercial.fn_electronica_debe_stock(uuid)',
  $q$and f.ambiente = 'PRODUCCION' and f.comprobante = 'FACTURA'$q$,
  $q$and f.ambiente = 'PRODUCCION' and f.comprobante = 'FACTURA' and not f.es_pago$q$, 1);
select pg_temp.parchar('comercial.emitir_nota_x(uuid,jsonb)',
  $q$and f.estado = 'PENDIENTE') then$q$, $q$and f.estado = 'PENDIENTE' and not f.es_pago) then$q$, 1);
select pg_temp.parchar('comercial.descontar_stock_factura(uuid)',
  $q$if not found or f.ambiente <> 'PRODUCCION'$q$, $q$if not found or f.es_pago or f.ambiente <> 'PRODUCCION'$q$, 1);

-- La A/B lleva lo que el cliente pagó: hasta lo pedido, sin copiar a la X.
select pg_temp.parchar('comercial.preparar_factura_venta(uuid,uuid,jsonb,date)',
  $q$if exists (select 1 from comercial.facturas_x x$q$,
  $q$if exists (select 1 from comercial.pedidos v where v.id = p_pedido_id and not v.es_venta)
       and exists (select 1 from comercial.facturas_x x$q$, 1);
select pg_temp.parchar('comercial.preparar_factura(uuid,uuid)',
  $q$if exists (select 1 from comercial.facturas_x n$q$,
  $q$if not v_pedido.es_venta and exists (select 1 from comercial.facturas_x n$q$, 1);
select pg_temp.parchar('comercial.preparar_nota(uuid,jsonb)',
  $q$if v_concepto = 'DEVOLUCION_UTIL' then$q$,
  $q$if v_concepto = 'DEVOLUCION_UTIL' and v_f.es_pago then
      raise exception 'La factura % no mueve stock: para que la mercadería vuelva, hacé la nota de la factura X.', v_f.tipo
        using errcode = 'check_violation';
    end if;
    if v_concepto = 'DEVOLUCION_UTIL' then$q$, 1);

-- Lo ya facturado de un pedido es lo que salió con la X.
select pg_temp.parchar('comercial.renglones_por_facturar(uuid)',
  $q$f.anulada_en is null$q$, $q$f.anulada_en is null and not f.es_pago$q$, 1);
select pg_temp.parchar('comercial.fn_renglones_a_facturar(uuid)',
  $q$f.anulada_en is null$q$, $q$f.anulada_en is null and not f.es_pago$q$, 1);

-- Una A/B cargada (PDF) se guarda, sin despacho ni movimientos.
select pg_temp.parchar('comercial.cargar_factura_x(uuid,jsonb)',
  $q$f.anulada_en is null$q$, $q$f.anulada_en is null and not f.es_pago$q$, 2);
select pg_temp.parchar('comercial.cargar_factura_x(uuid,jsonb)',
  $q$insert into comercial.despachos_pt (pedido_id, deposito_id, con_faltantes, observacion, factura_x_id)$q$,
  $q$if (select x.es_pago from comercial.facturas_x x where x.id = v_factura) then
    return jsonb_build_object('factura_id', v_factura, 'deposito_id', v_dep, 'negativos', '[]'::jsonb,
                              'sin_catalogo', v_sin_catalogo, 'es_pago', true);
  end if;

  insert into comercial.despachos_pt (pedido_id, deposito_id, con_faltantes, observacion, factura_x_id)$q$, 1);
select pg_temp.parchar('comercial.cargar_factura_venta(jsonb)',
  $q$-- Sale todo lo facturado: primero de lotes despachables$q$,
  $q$if (select x.es_pago from comercial.facturas_x x where x.id = v_factura) then
    return jsonb_build_object('factura_id', v_factura, 'deposito_id', v_dep, 'negativos', '[]'::jsonb,
                              'sin_catalogo', v_sin_catalogo, 'es_pago', true);
  end if;

  -- Sale todo lo facturado: primero de lotes despachables$q$, 1);
select pg_temp.parchar('comercial.actualizar_factura_venta(jsonb,uuid)',
  $q$if p_pedido_id is not null then$q$,
  $q$perform set_config('comercial.factura_como_antes', case when v_vieja.es_pago then '' else '1' end, true);
  if p_pedido_id is not null then$q$, 1);

-- ---------------------------------------------------------------------------
-- 3. Recibo: solo baja la deuda. No entra plata a ninguna cuenta de Tesorería
-- ---------------------------------------------------------------------------
alter table comercial.cobros_cliente alter column cuenta_id drop not null;
alter table comercial.cobros_cliente add column pedido_id uuid references comercial.pedidos (id);
alter table comercial.cobros_cliente add constraint cobros_cliente_recibo_sin_cuenta
  check (cuenta_id is not null or (coalesce(empresa, '') = 'X' and pedido_id is not null));
create index cobros_cliente_pedido_idx on comercial.cobros_cliente (pedido_id) where pedido_id is not null;
comment on column comercial.cobros_cliente.cuenta_id is
  'A qué cuenta entró la plata. Vacía en un recibo: solo baja la deuda (D-deuda-por-x-1).';

select pg_temp.parchar('comercial.fn_cobro_cliente_fondos()',
  $q$if tg_op = 'INSERT' then$q$,
  $q$if tg_op = 'INSERT' and new.cuenta_id is null then
    return new;
  end if;
  if tg_op = 'INSERT' then$q$, 1);
select pg_temp.parchar('comercial.fn_cobro_cliente_fondos()',
  $q$select * into v_mov from comercial.movimientos_fondos$q$,
  $q$if new.cuenta_id is null then
    return new;
  end if;
  select * into v_mov from comercial.movimientos_fondos$q$, 1);

create function comercial.registrar_recibo(p_pedido_id uuid, p_importe numeric, p_fecha date default null,
                                           p_observacion text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p     comercial.pedidos%rowtype;
  v_cli   uuid;
  v_id    uuid;
  v_fecha date := coalesce(p_fecha, comercial.hoy());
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
  select * into v_p from comercial.pedidos where id = p_pedido_id;
  if not found or not v_p.es_venta or v_p.eliminado_en is not null then
    raise exception 'No es un pedido de venta vigente.' using errcode = 'check_violation';
  end if;
  v_cli := coalesce(v_p.cliente_id, comercial.cliente_por_nombre(v_p.cliente));
  if v_cli is null then
    raise exception 'El pedido % no tiene cliente del padrón: asignáselo para que el pago baje su deuda.', v_p.numero
      using errcode = 'check_violation';
  end if;
  if v_fecha < (select s.fecha from comercial.v_arranque_cuenta s where s.cliente_id = v_cli) then
    raise exception 'Ese pago es anterior al saldo inicial del cliente: ya está contado ahí.' using errcode = 'check_violation';
  end if;
  insert into comercial.cobros_cliente (cliente_id, fecha, cuenta_id, medio, importe, referencia, observacion, deuda, empresa, pedido_id)
  values (v_cli, v_fecha, null, 'OTRO', p_importe, 'Pedido ' || v_p.numero, nullif(btrim(p_observacion), ''), 'X', 'X', p_pedido_id)
  returning id into v_id;
  return jsonb_build_object('recibo_id', v_id, 'cliente_id', v_cli,
    'saldo', (select s.saldo_x from comercial.v_saldos_clientes s where s.cliente_id = v_cli));
end;
$$;
comment on function comercial.registrar_recibo(uuid, numeric, date, text) is
  'D-deuda-por-x-1: el cliente pagó. Solo baja su deuda X: sin PDF, sin ARCA, sin stock y sin Tesorería. Se anula con anular_cobro_cliente.';
revoke execute on function comercial.registrar_recibo(uuid, numeric, date, text) from public, anon;
grant execute on function comercial.registrar_recibo(uuid, numeric, date, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Las cuentas
-- ---------------------------------------------------------------------------
create or replace view comercial.v_facturas_x_cuenta with (security_invoker = true) as
select x.id as factura_x_id, x.tipo, x.numero, x.fecha, x.cargada_en, x.comprobante, x.cliente, x.canal,
       coalesce(x.total, 0) as total, c.cliente_id,
       case when x.tipo in ('A', 'B', 'C') and not x.es_pago then 'AB' else 'X' end as deuda,
       nullif(regexp_replace(x.emisor_cuit, '\D', '', 'g'), '') as emisor_cuit,
       x.es_pago
  from comercial.facturas_x x
  left join comercial.pedidos p on p.id = x.pedido_id
  cross join lateral (
    select coalesce(x.cliente_id, p.cliente_id, comercial.cliente_por_nombre(x.cliente)) as cliente_id
  ) c
  left join comercial.v_arranque_cuenta s on s.cliente_id = c.cliente_id
 where x.anulada_en is null
   and x.fecha >= coalesce(s.fecha, '2026-12-24'::date)
   and not exists (select 1 from comercial.facturas_x_emitidas e
                    where e.factura_x_id = x.id and e.factura_id is not null)
   and comercial.factura_x_reemplazada_por(x.id) is null
   and not exists (
     select 1 from comercial.facturas f
      where f.estado = 'AUTORIZADA' and f.ambiente = 'PRODUCCION' and f.tipo = x.tipo and f.comprobante = x.comprobante
        and f.punto_venta || '-' || f.numero = x.numero_normalizado
        and (regexp_replace(x.emisor_cuit, '\D', '', 'g') = ''
             or regexp_replace(x.emisor_cuit, '\D', '', 'g') = f.cuit_emisor));

create or replace view comercial.v_cuenta_corriente_clientes with (security_invoker = true) as
select z.cliente_id, z.fecha, z.momento, z.movimiento, z.detalle_tipo, z.referencia, z.factura_id, z.cobro_id,
       z.debe, z.haber, z.ambiente, z.deuda, z.factura_x_id, z.emisor_cuit,
       coalesce(c.empresa, case when z.deuda = 'X' then 'X' else z.emisor_cuit end) as empresa
  from (
    -- La A/B que es un pago va al haber. Su nota de crédito la deshace; la de
    -- débito suma un cargo, y la de crédito sobre esa lo quita.
    select f.cliente_id, f.fecha, f.creado_en as momento, f.comprobante as movimiento, f.tipo as detalle_tipo,
           lpad(f.punto_venta::text, 4, '0') || '-' || lpad(coalesce(f.numero, 0)::text, 8, '0') as referencia,
           f.id as factura_id, null::uuid as cobro_id,
           case when d.al_haber then 0::numeric else f.importe_total end as debe,
           case when d.al_haber then f.importe_total else 0::numeric end as haber,
           f.ambiente::text as ambiente, case when d.es_pago then 'X' else 'AB' end as deuda,
           null::uuid as factura_x_id, f.cuit_emisor as emisor_cuit
      from comercial.facturas f
      left join comercial.facturas_externas x on x.id = f.factura_externa_id
      -- La nota sobre una A/B de Holistor cargada como pago también lo deshace.
      cross join lateral (
        select f.es_pago or exists (
          select 1 from comercial.facturas_x fx
           where fx.es_pago and fx.anulada_en is null and fx.comprobante = 'FACTURA' and fx.tipo = x.tipo
             and fx.numero_normalizado = x.punto_venta || '-' || x.numero
             and regexp_replace(fx.emisor_cuit, '\D', '', 'g') in ('', x.cuit_emisor)) as es_pago
      ) q
      cross join lateral (
        select q.es_pago,
               case
                 when not q.es_pago then f.comprobante = 'NOTA_CREDITO'
                 when f.comprobante = 'NOTA_CREDITO' then exists (
                   select 1 from comercial.facturas a where a.id = f.factura_asociada_id and a.comprobante = 'NOTA_DEBITO')
                 else f.comprobante = 'FACTURA'
               end as al_haber
      ) d
      left join comercial.v_arranque_cuenta s on s.cliente_id = f.cliente_id
     where f.estado = 'AUTORIZADA'
       and (s.fecha is null or f.fecha >= s.fecha)
       and (x.id is null
            or x.fecha < coalesce(s.fecha, '2026-12-24'::date)
            or exists (select 1 from comercial.v_facturas_x_cuenta v
                         join comercial.facturas_x fx on fx.id = v.factura_x_id
                        where v.comprobante = 'FACTURA' and v.tipo = x.tipo and v.cliente_id = f.cliente_id
                          and fx.numero_normalizado = x.punto_venta || '-' || x.numero
                          and regexp_replace(fx.emisor_cuit, '\D', '', 'g') in ('', x.cuit_emisor)))
    union all
    select v.cliente_id, v.fecha, v.cargada_en, v.comprobante, v.tipo, v.numero, null::uuid, null::uuid,
           case when d.al_haber then 0::numeric else v.total end,
           case when d.al_haber then v.total else 0::numeric end,
           null::text, v.deuda, v.factura_x_id, case when v.tipo in ('A', 'B', 'C') then v.emisor_cuit end
      from comercial.v_facturas_x_cuenta v
      cross join lateral (
        select case when v.es_pago then v.comprobante = 'FACTURA' else v.comprobante = 'NOTA_CREDITO' end as al_haber
      ) d
     where v.cliente_id is not null
    union all
    select f.cliente_id, f.fecha, f.creado_en, 'PASO_A_ARCA', x.tipo, x.numero, null::uuid, null::uuid,
           0, coalesce(x.total, 0), null::text, 'X', x.id, null::text
      from comercial.facturas_x x
      join comercial.facturas f on f.id = comercial.factura_x_reemplazada_por(x.id)
      left join comercial.v_arranque_cuenta s on s.cliente_id = f.cliente_id
     where x.tipo not in ('A', 'B', 'C')
       and x.fecha < coalesce(s.fecha, '2026-12-24'::date) and f.fecha >= coalesce(s.fecha, '2026-12-24'::date)
    union all
    -- Sin cuenta de Tesorería es un recibo.
    select k.cliente_id, k.fecha, k.registrado_en, case when k.cuenta_id is null then 'RECIBO' else 'COBRO' end,
           case when k.cuenta_id is null then '' else k.medio::text end, coalesce(k.referencia, ''),
           null::uuid, k.id, 0, k.importe, null::text, k.deuda, null::uuid, null::text
      from comercial.cobros_cliente k
      left join comercial.v_arranque_cuenta s on s.cliente_id = k.cliente_id
     where k.anulado_en is null and (s.fecha is null or k.fecha >= s.fecha)
    union all
    select s.cliente_id, s.fecha, '-infinity'::timestamptz, 'SALDO_INICIAL', '', coalesce(s.observacion, ''),
           null::uuid, null::uuid, greatest(s.importe, 0), greatest(-s.importe, 0), null::text, s.deuda,
           null::uuid, s.emisor_cuit
      from comercial.saldos_iniciales s
     where s.anulado_en is null and s.cliente_id is not null
  ) z
  left join comercial.cobros_cliente c on c.id = z.cobro_id;

-- Lo que queda por cobrar y lo que falta despachar no miran las A/B que son pagos.
do $$
declare
  v_def text;
  v_de  text;
begin
  v_def := pg_get_viewdef('comercial.v_facturas_pendientes_cobro'::regclass);
  v_de  := $q$(f.estado = 'AUTORIZADA'::comercial.estado_factura_enum)$q$;
  if (length(v_def) - length(replace(v_def, v_de, ''))) / length(v_de) <> 1 then
    raise exception 'v_facturas_pendientes_cobro no es la esperada.';
  end if;
  execute 'create or replace view comercial.v_facturas_pendientes_cobro with (security_invoker = true) as '
          || replace(v_def, v_de, '(' || v_de || ' and not f.es_pago)');

  v_def := pg_get_viewdef('comercial.v_faltantes_pedido'::regclass);
  v_de  := '(f.anulada_en IS NULL)';
  if (length(v_def) - length(replace(v_def, v_de, ''))) / length(v_de) <> 2 then
    raise exception 'v_faltantes_pedido no es la esperada.';
  end if;
  execute 'create or replace view comercial.v_faltantes_pedido with (security_invoker = true) as '
          || replace(v_def, v_de, '(f.anulada_en IS NULL AND NOT f.es_pago)');
end;
$$;
