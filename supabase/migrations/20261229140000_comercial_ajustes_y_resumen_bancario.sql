-- Propósito: 1. ajuste acreedor y ajuste deudor en la cuenta corriente de un
--               proveedor: corrigen una orden de pago o una factura de compra;
--            2. resumen bancario: un comprobante de compra del banco, con lo que
--               cobra por la tarjeta corporativa (mantenimiento, intereses,
--               percepciones e impuestos) renglón por renglón.
-- Reglas:    RN-50 (auditoría), RN-63 (cuentas corrientes), invariantes 3, 6, 7
--            y 8 (se corrige con otro registro, nunca editando).
--            D-ajustes-proveedores-1 (pedido del 2026-12-29).
-- Fecha:     2026-12-29
--
-- EL SIGNO. La deuda con un proveedor es un pasivo: el ajuste acreedor (haber
-- contable) la aumenta y el deudor (debe contable) la baja. En las vistas de la
-- app «debe» es lo que aumenta la deuda, así que ahí van al revés que en los
-- libros. La pantalla dice «sube» y «baja», sin debe ni haber.
--
-- No mueven plata de caja o banco, ni stock, ni IVA.

-- ===========================================================================
-- 1. Ajustes
-- ===========================================================================

create table comercial.ajustes_proveedor (
  id               uuid primary key default gen_random_uuid(),
  proveedor_id     uuid not null references gmp.proveedores(id),
  tipo             text not null check (tipo in ('ACREEDOR', 'DEUDOR')),
  empresa          text not null check (empresa = 'X' or empresa ~ '^[0-9]{11}$'),
  fecha            date not null default comercial.hoy(),
  importe          numeric(16,2) not null check (importe > 0),
  motivo           text not null check (length(btrim(motivo)) >= 3),
  pago_id          uuid references comercial.pagos_proveedor(id),
  comprobante_id   uuid references comercial.comprobantes_proveedor(id),
  registrado_por   uuid not null references core.usuarios(id) default core.usuario_actual(),
  registrado_en    timestamptz not null default now(),
  anulado_en       timestamptz,
  anulado_por      uuid references core.usuarios(id),
  motivo_anulacion text,
  constraint ajustes_proveedor_que_corrige check (
    (pago_id is null or tipo = 'ACREEDOR') and (comprobante_id is null or tipo = 'DEUDOR')
  ),
  constraint ajustes_proveedor_anulacion check (
    (anulado_en is null and anulado_por is null and motivo_anulacion is null)
    or (anulado_en is not null and anulado_por is not null and length(btrim(coalesce(motivo_anulacion, ''))) > 0)
  )
);
comment on table comercial.ajustes_proveedor is
  'Ajustes de la cuenta corriente de un proveedor. ACREEDOR corrige una orden de pago y aumenta lo que le debemos; DEUDOR '
  'corrige una factura de compra y lo baja. No mueven caja, stock ni IVA. No se editan: se anulan con motivo.';
comment on column comercial.ajustes_proveedor.empresa is 'En la cuenta de quién va: CUIT del emisor, o X.';
create index ajustes_proveedor_proveedor_idx on comercial.ajustes_proveedor (proveedor_id, fecha);
create index ajustes_proveedor_pago_idx on comercial.ajustes_proveedor (pago_id) where pago_id is not null;
create index ajustes_proveedor_comprobante_idx on comercial.ajustes_proveedor (comprobante_id) where comprobante_id is not null;
create index ajustes_proveedor_registrado_por_idx on comercial.ajustes_proveedor (registrado_por);
create index ajustes_proveedor_anulado_por_idx on comercial.ajustes_proveedor (anulado_por) where anulado_por is not null;

create function comercial.fn_ajuste_proveedor()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_pago comercial.pagos_proveedor%rowtype;
  v_comp comercial.comprobantes_proveedor%rowtype;
  v_tope numeric;
begin
  if tg_op = 'UPDATE' then
    if old.anulado_en is not null
       or (to_jsonb(new) - array['anulado_en', 'anulado_por', 'motivo_anulacion'])
          is distinct from (to_jsonb(old) - array['anulado_en', 'anulado_por', 'motivo_anulacion']) then
      raise exception 'Un ajuste no se edita: se anula con motivo y se carga el correcto.'
        using errcode = 'restrict_violation';
    end if;
    return new;
  end if;

  if new.fecha > comercial.hoy() then
    raise exception 'La fecha del ajuste no puede ser futura.' using errcode = 'check_violation';
  end if;
  if exists (select 1 from comercial.v_arranque_cuenta a
              where a.proveedor_id = new.proveedor_id and a.fecha > new.fecha) then
    raise exception 'La cuenta arranca del saldo inicial: un ajuste anterior no contaría. Poné esa fecha o una posterior.'
      using errcode = 'check_violation';
  end if;

  if new.pago_id is not null then
    select * into v_pago from comercial.pagos_proveedor where id = new.pago_id for update;
    if v_pago.id is null or v_pago.anulado_en is not null then
      raise exception 'El pago que corrige no existe o está anulado.' using errcode = 'check_violation';
    end if;
    if v_pago.proveedor_id <> new.proveedor_id or v_pago.empresa is distinct from new.empresa then
      raise exception 'El pago es de otro proveedor o de otra empresa.' using errcode = 'check_violation';
    end if;
    v_tope := v_pago.importe
      - coalesce((select sum(a.importe) from comercial.ajustes_proveedor a
                   where a.pago_id = new.pago_id and a.anulado_en is null), 0);
  elsif new.comprobante_id is not null then
    select * into v_comp from comercial.comprobantes_proveedor where id = new.comprobante_id for update;
    if v_comp.id is null or v_comp.anulado_en is not null or v_comp.tipo::text like 'NOTA_CREDITO%' then
      raise exception 'El comprobante que corrige no existe, está anulado o es una nota de crédito.'
        using errcode = 'check_violation';
    end if;
    if v_comp.proveedor_id <> new.proveedor_id or v_comp.empresa is distinct from new.empresa then
      raise exception 'El comprobante es de otro proveedor o de otra empresa.' using errcode = 'check_violation';
    end if;
    v_tope := coalesce(v_comp.importe_total, 0)
      - coalesce((select sum(n.importe_total) from comercial.comprobantes_proveedor n
                   where n.comprobante_asociado_id = new.comprobante_id and n.anulado_en is null), 0)
      - coalesce((select sum(a.importe) from comercial.ajustes_proveedor a
                   where a.comprobante_id = new.comprobante_id and a.anulado_en is null), 0);
  end if;
  if new.importe > v_tope then
    raise exception 'El ajuste es mayor que lo que corrige: como mucho $%.', greatest(v_tope, 0)
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke execute on function comercial.fn_ajuste_proveedor() from public, anon, authenticated;
create trigger trg_ajuste_proveedor before insert or update on comercial.ajustes_proveedor
  for each row execute function comercial.fn_ajuste_proveedor();
create trigger trg_sellar_autores before insert or update on comercial.ajustes_proveedor
  for each row execute function core.fn_sellar_autores('registrado_por', 'anulado_por');

create function comercial.anular_ajuste_proveedor(p_id uuid, p_motivo text)
returns void
language plpgsql
set search_path = ''
as $$
begin
  update comercial.ajustes_proveedor
     set anulado_en = now(), anulado_por = core.usuario_actual(), motivo_anulacion = btrim(p_motivo)
   where id = p_id;
  if not found then
    raise exception 'El ajuste no existe o tu rol no puede anularlo.';
  end if;
end;
$$;
comment on function comercial.anular_ajuste_proveedor(uuid, text) is
  'Anula un ajuste con su motivo: el saldo vuelve a como estaba.';
revoke execute on function comercial.anular_ajuste_proveedor(uuid, text) from public, anon;
grant execute on function comercial.anular_ajuste_proveedor(uuid, text) to authenticated;

-- Anular el pago o la factura con su ajuste vigente corregiría dos veces.
-- SECURITY DEFINER: Gerencia de Producción anula comprobantes y no lee ajustes.
create function comercial.fn_no_anular_con_ajuste()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from comercial.ajustes_proveedor a
              where (a.pago_id = new.id or a.comprobante_id = new.id) and a.anulado_en is null) then
    raise exception 'Tiene un ajuste vigente en la cuenta corriente: anulá primero el ajuste.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke execute on function comercial.fn_no_anular_con_ajuste() from public, anon, authenticated;
create trigger trg_no_anular_con_ajuste before update on comercial.pagos_proveedor
  for each row when (old.anulado_en is null and new.anulado_en is not null)
  execute function comercial.fn_no_anular_con_ajuste();
create trigger trg_no_anular_con_ajuste before update on comercial.comprobantes_proveedor
  for each row when (old.anulado_en is null and new.anulado_en is not null)
  execute function comercial.fn_no_anular_con_ajuste();

alter table comercial.ajustes_proveedor enable row level security;
alter table comercial.ajustes_proveedor force  row level security;
revoke all on comercial.ajustes_proveedor from public, anon, authenticated;
grant select on comercial.ajustes_proveedor to authenticated;
grant insert (proveedor_id, tipo, empresa, fecha, importe, motivo, pago_id, comprobante_id)
  on comercial.ajustes_proveedor to authenticated;
grant update (anulado_en, anulado_por, motivo_anulacion) on comercial.ajustes_proveedor to authenticated;
create policy ajustes_proveedor_select_administracion on comercial.ajustes_proveedor
  for select to authenticated using (core.es_rol('ADMINISTRACION', 'GERENCIA', 'ADMINISTRADOR_SISTEMA'));
create policy ajustes_proveedor_insert_administracion on comercial.ajustes_proveedor
  for insert to authenticated
  with check (core.es_rol('ADMINISTRACION', 'GERENCIA') and registrado_por = core.usuario_actual());
create policy ajustes_proveedor_update_administracion on comercial.ajustes_proveedor
  for update to authenticated using (core.es_rol('ADMINISTRACION', 'GERENCIA'))
  with check (core.es_rol('ADMINISTRACION', 'GERENCIA'));
comment on policy ajustes_proveedor_select_administracion on comercial.ajustes_proveedor is
  'RN-63: los mismos que ven los pagos a proveedores.';
comment on policy ajustes_proveedor_insert_administracion on comercial.ajustes_proveedor is
  'D-ajustes-proveedores-1: los cargan Administración y Gerencia, los mismos que registran los pagos.';
comment on policy ajustes_proveedor_update_administracion on comercial.ajustes_proveedor is
  'Solo la anulación: fn_ajuste_proveedor rechaza cualquier otro cambio (invariante 8).';
select core.adjuntar_auditoria('comercial.ajustes_proveedor');

-- ===========================================================================
-- 2. Resumen bancario: un comprobante de compra más
-- ===========================================================================

-- El valor nuevo no se puede usar en esta misma transacción: de acá en adelante
-- se compara como texto.
alter type comercial.tipo_comprobante_proveedor_enum add value if not exists 'RESUMEN_BANCARIO';

alter table comercial.comprobantes_proveedor
  add column referencia text,
  add column detalle    jsonb,
  drop constraint comprobantes_proveedor_numerado,
  drop constraint comprobantes_proveedor_iva_discriminado,
  add constraint comprobantes_proveedor_numerado check (
    (tipo::text in ('SIN_FACTURA', 'RESUMEN_BANCARIO') and punto_venta is null and numero is null)
    or (tipo::text not in ('SIN_FACTURA', 'RESUMEN_BANCARIO') and punto_venta is not null and numero is not null)
  ),
  add constraint comprobantes_proveedor_iva_discriminado check (
    case when tipo::text in ('FACTURA_A', 'NOTA_CREDITO_A', 'RESUMEN_BANCARIO')
      then importe_neto is not null and importe_iva is not null
           and importe_total = importe_neto + importe_iva + coalesce(importe_otros, 0)
      else importe_neto is null and importe_iva is null and importe_otros is null
    end
  ),
  add constraint comprobantes_proveedor_resumen check (
    case when tipo::text = 'RESUMEN_BANCARIO'
      then length(btrim(coalesce(referencia, ''))) > 0 and detalle is not null
           and empresa is not null and recepcion_id is null
      else referencia is null and detalle is null
    end
  );
comment on column comercial.comprobantes_proveedor.referencia is
  'Resumen bancario: su número, o los últimos 4 de la tarjeta. Nunca el número entero de la tarjeta.';
comment on column comercial.comprobantes_proveedor.detalle is
  'Resumen bancario: [{concepto, importe, alicuota?, iva?}]. De acá salen el neto, el IVA y los otros importes.';

-- El mismo resumen no se carga dos veces.
create unique index comprobantes_proveedor_resumen_unico_idx
  on comercial.comprobantes_proveedor (proveedor_id, empresa, fecha, lower(btrim(referencia)))
  where anulado_en is null and referencia is not null;

create function comercial.fn_resumen_bancario()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  r       record;
  v_neto  numeric := 0;
  v_iva   numeric := 0;
  v_otros numeric := 0;
begin
  if jsonb_typeof(coalesce(new.detalle, 'null'::jsonb)) <> 'array' then
    raise exception 'Falta el detalle del resumen.' using errcode = 'check_violation';
  end if;
  for r in
    select e ->> 'concepto' as concepto, (e ->> 'importe')::numeric as importe,
           (e ->> 'alicuota')::numeric as alicuota, coalesce((e ->> 'iva')::numeric, 0) as iva
      from jsonb_array_elements(new.detalle) e
  loop
    if r.concepto is null or r.concepto not in ('MANTENIMIENTO', 'INTERESES', 'PERCEPCION_IVA',
                                                'PERCEPCION_IIBB', 'SELLOS', 'OTROS') then
      raise exception 'Renglón del resumen desconocido: %.', coalesce(r.concepto, 'sin concepto')
        using errcode = 'check_violation';
    end if;
    if r.importe is null or r.importe <= 0 or r.importe <> round(r.importe, 2) or r.iva <> round(r.iva, 2) then
      raise exception 'Cada renglón del resumen lleva un importe mayor que cero, con dos decimales como mucho.'
        using errcode = 'check_violation';
    end if;
    if r.alicuota is null then
      if r.iva <> 0 then
        raise exception 'Un renglón con IVA tiene que decir su alícuota.' using errcode = 'check_violation';
      end if;
      v_otros := v_otros + r.importe;
    else
      if r.concepto not in ('MANTENIMIENTO', 'INTERESES') or r.alicuota not in (10.5, 21, 27) or r.iva <= 0 then
        raise exception 'El IVA va en mantenimiento o intereses, con alícuota 10,5, 21 o 27 y su importe.'
          using errcode = 'check_violation';
      end if;
      v_neto := v_neto + r.importe;
      v_iva  := v_iva + r.iva;
    end if;
  end loop;
  if new.importe_total is not null and new.importe_total <> v_neto + v_iva + v_otros then
    raise exception 'El total del resumen no es la suma de sus renglones (%).', v_neto + v_iva + v_otros
      using errcode = 'check_violation';
  end if;
  new.importe_neto  := v_neto;
  new.importe_iva   := v_iva;
  new.importe_otros := v_otros;
  new.importe_total := v_neto + v_iva + v_otros;
  new.referencia    := btrim(new.referencia);
  return new;
end;
$$;
revoke execute on function comercial.fn_resumen_bancario() from public, anon, authenticated;
create trigger trg_resumen_bancario before insert on comercial.comprobantes_proveedor
  for each row when (new.tipo::text = 'RESUMEN_BANCARIO')
  execute function comercial.fn_resumen_bancario();

-- El resto de los comprobantes lo sigue cargando quien recibe la mercadería.
alter policy comprobantes_proveedor_insert_carga on comercial.comprobantes_proveedor
  with check (core.es_rol('ADMINISTRACION', 'GERENCIA', 'GERENCIA_PRODUCCION',
                          'DIRECCION_TECNICA', 'OPERARIO', 'CONTROL_CALIDAD')
              and registrado_por = core.usuario_actual()
              and (tipo::text <> 'RESUMEN_BANCARIO' or core.es_rol('ADMINISTRACION', 'GERENCIA')));
comment on policy comprobantes_proveedor_insert_carga on comercial.comprobantes_proveedor is
  'RN-65: lo carga quien recibe (roles de «Registrar recepción», §3.3) o Administración cuando llega la factura. '
  'El resumen bancario, solo Administración y Gerencia (D-ajustes-proveedores-1).';

-- ===========================================================================
-- 3. Las vistas que lo cuentan
-- ===========================================================================

do $$
declare
  v_def text;
  v_new text;
  v     text;
begin
  -- El IVA del resumen es crédito fiscal como el de una factura A, y su gasto va sin IVA.
  foreach v in array array['v_iva_mensual', 'v_resultado_mensual'] loop
    v_def := pg_get_viewdef(('comercial.' || v)::regclass);
    v_new := regexp_replace(v_def, $r$\((\w+)\.tipo = 'FACTURA_A'::comercial\.tipo_comprobante_proveedor_enum\)$r$,
                            $r$((\1.tipo)::text = ANY (ARRAY['FACTURA_A'::text, 'RESUMEN_BANCARIO'::text]))$r$, 'g');
    if v_new = v_def then raise exception 'comercial.% no es la esperada.', v; end if;
    execute format('create or replace view comercial.%I with (security_invoker = true) as %s', v, v_new);
  end loop;

  -- Lo que queda por pagar de una factura descuenta los ajustes que la corrigen.
  v_def := rtrim(pg_get_viewdef('comercial.v_comprobantes_proveedor_pendientes'::regclass), E'; \n');
  execute format($s$create or replace view comercial.v_comprobantes_proveedor_pendientes with (security_invoker = true) as
    select y.comprobante_id, y.proveedor_id, y.tipo, y.punto_venta, y.numero, y.fecha, y.vencimiento_pago,
           y.recepcion_id, y.importe_total, y.notas_credito, y.imputado,
           greatest(y.importe_total - y.notas_credito - y.imputado - coalesce(aj.total, 0), 0::numeric) as pendiente,
           y.empresa, coalesce(aj.total, 0) as ajustado, k.referencia
      from (%s) y
      join comercial.comprobantes_proveedor k on k.id = y.comprobante_id
      left join lateral (select sum(a.importe) as total from comercial.ajustes_proveedor a
                          where a.comprobante_id = y.comprobante_id and a.anulado_en is null) aj on true$s$, v_def);

  -- La cuenta corriente: el resumen con su referencia, y los ajustes.
  v_def := rtrim(pg_get_viewdef('comercial.v_cuenta_corriente_proveedores'::regclass), E'; \n');
  v_new := regexp_replace(v_def, $r$\((\w+)\.punto_venta IS NULL\) THEN 'solo remito'::text$r$,
                          $r$(\1.punto_venta IS NULL) THEN coalesce(\1.referencia, 'solo remito'::text)$r$);
  if v_new = v_def then raise exception 'v_cuenta_corriente_proveedores no es la esperada.'; end if;
  execute format($s$create or replace view comercial.v_cuenta_corriente_proveedores with (security_invoker = true) as
    select y.*, null::uuid as ajuste_id from (%s) y
    union all
    select a.proveedor_id, a.fecha, a.registrado_en, 'AJUSTE_' || a.tipo, 'AJUSTE_' || a.tipo,
           a.motivo || coalesce(' · corrige el pago del ' || to_char(p.fecha, 'DD/MM/YYYY'),
             ' · corrige ' || coalesce(c.referencia,
               lpad(c.punto_venta::text, 4, '0') || '-' || lpad(c.numero::text, 8, '0'),
               'el comprobante del ' || to_char(c.fecha, 'DD/MM/YYYY')), ''),
           null, null,
           case when a.tipo = 'ACREEDOR' then a.importe else 0 end,
           case when a.tipo = 'DEUDOR' then a.importe else 0 end,
           null, null, null, a.empresa, a.id
      from comercial.ajustes_proveedor a
      left join comercial.v_arranque_cuenta s on s.proveedor_id = a.proveedor_id
      left join comercial.pagos_proveedor p on p.id = a.pago_id
      left join comercial.comprobantes_proveedor c on c.id = a.comprobante_id
     where a.anulado_en is null and (s.fecha is null or a.fecha >= s.fecha)$s$, v_new);
end;
$$;
comment on view comercial.v_cuenta_corriente_proveedores is
  'Cuenta corriente por proveedor. «debe» aumenta lo que le debemos (comprobantes, ajuste acreedor); «haber» lo baja (notas '
  'de crédito, pagos, ajuste deudor). Arranca del saldo inicial, si lo tiene. Sin anulados.';
