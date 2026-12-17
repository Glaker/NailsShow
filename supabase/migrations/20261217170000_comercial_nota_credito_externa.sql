-- ---------------------------------------------------------------------------
-- Propósito : Nota de crédito electrónica sobre una factura emitida fuera de la
--             app (Holistor), total o parcial, verificando antes en ARCA que la
--             factura original exista y esté autorizada.
-- Reglas    : RN-56 (se corrige con una nota de crédito vinculada), RN-55
--             (numeración por emisor, punto de venta y tipo), RN-57, RN-50.
--             Invariante 8. Pedido de Administración del 2026-12-17.
-- Fecha     : 2026-12-17
-- ---------------------------------------------------------------------------
--
-- LA ORIGINAL SE TOMA DE ARCA. La Edge Function la consulta con FECompConsultar
-- y acá se guarda esa respuesta en comercial.facturas_externas. Importes,
-- alícuotas y receptor de la nota salen de ahí, no de lo que se escribió en la
-- pantalla. preparar_nota_credito_externa exige la clave de la emisión
-- (arca_registro_clave): una respuesta de ARCA no se puede inventar desde el
-- navegador.
--
-- TOTAL O PARCIAL. La suma de las notas emitidas desde la app no supera el total
-- de la original. Las que se hubieran hecho en Holistor no se ven desde acá: la
-- pantalla lo avisa. Una parcial sobre una factura con más de una alícuota se
-- rechaza, porque no se sabe a cuál corresponde.
--
-- CUENTA CORRIENTE. La factura de Holistor no está en la cuenta corriente de la
-- app. Su nota tampoco entra: dejaría un saldo a favor que no existe. Se ve en
-- «Facturas» y la pantalla avisa que la cuenta se corrige donde está la factura.
--
-- REPORTES. Resta en IVA, ventas y resultado mensual: es un comprobante emitido
-- en el mes. No resta en ventas por producto ni en el resultado de gestión,
-- porque no tiene renglones. Tampoco en el tope del monotributo
-- (v_facturado_emisores), que nunca sumó la factura original. Criterio a
-- confirmar por Administración: D-nc-factura-holistor-1.

-- ===========================================================================
-- 1. La factura original
-- ===========================================================================

create table comercial.facturas_externas (
  id             uuid primary key default gen_random_uuid(),
  ambiente       comercial.ambiente_fiscal_enum not null,
  cuit_emisor    text not null check (comercial.cuit_valido(cuit_emisor)),
  tipo           text not null check (tipo in ('A', 'B', 'C')),
  codigo_arca    integer not null,
  punto_venta    integer not null check (punto_venta between 1 and 99999),
  numero         integer not null check (numero > 0),
  fecha          date not null,
  importe_total  numeric(16,2) not null check (importe_total > 0),
  respuesta_arca jsonb not null,
  registrada_por uuid not null references core.usuarios(id) default core.usuario_actual(),
  creado_en      timestamptz not null default now(),
  constraint facturas_externas_codigo check (codigo_arca = comercial.codigo_comprobante_arca(tipo, 'FACTURA')),
  unique (ambiente, cuit_emisor, codigo_arca, punto_venta, numero)
);

comment on table comercial.facturas_externas is
  'Facturas electrónicas emitidas fuera de la app (Holistor) sobre las que se hizo una nota de crédito. Los datos son los que '
  'devolvió ARCA. Sólo las escribe comercial.preparar_nota_credito_externa.';
comment on column comercial.facturas_externas.respuesta_arca is
  'Respuesta completa de FECompConsultar: evidencia de que la factura existe y está autorizada.';

alter table comercial.facturas_externas enable row level security;
alter table comercial.facturas_externas force  row level security;

grant select on comercial.facturas_externas to authenticated;

create policy facturas_externas_select_authenticated on comercial.facturas_externas
  for select to authenticated using (core.rol() is not null);
comment on policy facturas_externas_select_authenticated on comercial.facturas_externas is
  '§3.3: consulta habilitada para todos los roles, como comercial.facturas.';

select core.adjuntar_auditoria('comercial.facturas_externas');

-- Es evidencia: no cambia ni siquiera para el dueño de la tabla. El borrado ya
-- lo frena la auditoría.
create function comercial.fn_factura_externa_inmutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'La factura original registrada desde ARCA no se modifica.' using errcode = 'restrict_violation';
end;
$$;
comment on function comercial.fn_factura_externa_inmutable() is
  'RN-56: lo que ARCA contestó sobre la factura original no se edita.';
revoke execute on function comercial.fn_factura_externa_inmutable() from public, anon, authenticated;

create trigger trg_factura_externa_inmutable
  before update on comercial.facturas_externas
  for each row execute function comercial.fn_factura_externa_inmutable();

-- ===========================================================================
-- 2. La nota de crédito sin pedido
-- ===========================================================================

alter table comercial.facturas
  alter column pedido_id drop not null,
  add column factura_externa_id uuid references comercial.facturas_externas(id),
  add constraint facturas_con_pedido check (pedido_id is not null or factura_externa_id is not null),
  drop constraint facturas_nota_credito_asociada,
  add constraint facturas_nota_credito_asociada check (
    num_nonnulls(factura_asociada_id, factura_externa_id) = case comprobante when 'NOTA_CREDITO' then 1 else 0 end
    and (comprobante = 'FACTURA' or length(btrim(coalesce(motivo, ''))) > 0)
  );

comment on column comercial.facturas.factura_externa_id is
  'Factura emitida fuera de la app que corrige esta nota de crédito. Excluyente con factura_asociada_id.';

create index facturas_externa_idx on comercial.facturas (factura_externa_id) where factura_externa_id is not null;

-- Copia de la vigente (20260930150000) con dos cambios: el pedido puede faltar y
-- el comprobante asociado puede ser externo.
create or replace function comercial.fn_factura_para_arca(p_factura_id uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object(
    'factura_id',       f.id,
    'pedido_numero',    p.numero,
    'ambiente',         f.ambiente,
    'cuit_emisor',      f.cuit_emisor,
    'punto_venta',      f.punto_venta,
    'tipo',             f.tipo,
    'codigo_arca',      f.codigo_arca,
    'numero',           f.numero,
    'fecha',            to_char(f.fecha, 'YYYYMMDD'),
    'doc_tipo',         f.receptor_doc_tipo,
    'doc_numero',       f.receptor_doc_numero,
    'condicion_iva',    f.receptor_condicion_iva,
    'importe_neto',     f.importe_neto,
    'importe_iva',      f.importe_iva,
    'importe_total',    f.importe_total,
    'alicuotas',        f.alicuotas,
    'comprobante',      f.comprobante,
    'asociado',         case when coalesce(a.id, x.id) is null then null else jsonb_build_object(
                          'codigo_arca', coalesce(a.codigo_arca, x.codigo_arca),
                          'punto_venta', coalesce(a.punto_venta, x.punto_venta),
                          'numero',      coalesce(a.numero, x.numero),
                          'cuit_emisor', coalesce(a.cuit_emisor, x.cuit_emisor),
                          'fecha',       to_char(coalesce(a.fecha, x.fecha), 'YYYYMMDD')) end
  )
  from comercial.facturas f
  left join comercial.pedidos p on p.id = f.pedido_id
  left join comercial.facturas a on a.id = f.factura_asociada_id
  left join comercial.facturas_externas x on x.id = f.factura_externa_id
  where f.id = p_factura_id;
$$;

-- ===========================================================================
-- 3. Qué consultar en ARCA, y registrar la nota
-- ===========================================================================

create function comercial.consulta_factura_externa(
  p_emisor_id uuid, p_tipo text, p_punto_venta integer, p_numero integer
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_config comercial.configuracion_fiscal%rowtype;
  v_codigo integer := comercial.codigo_comprobante_arca(p_tipo, 'FACTURA');
begin
  if not core.es_rol('ADMINISTRACION', 'GERENCIA', 'GERENCIA_PRODUCCION', 'VENTAS') then
    raise exception 'Emitir notas de crédito es de Administración, Gerencia, Gerencia de Producción o Ventas.'
      using errcode = 'insufficient_privilege';
  end if;
  select * into v_config from comercial.configuracion_fiscal where id = p_emisor_id and vigente;
  if not found then
    raise exception 'Ese emisor no está vigente.' using errcode = 'check_violation';
  end if;
  if v_codigo is null then
    raise exception 'La factura original es A, B o C.' using errcode = 'check_violation';
  end if;
  if (v_config.condicion_iva = 'RESPONSABLE_INSCRIPTO') = (p_tipo = 'C') then
    raise exception '% no emite facturas %.', coalesce(v_config.razon_social, v_config.cuit_emisor), p_tipo
      using errcode = 'check_violation';
  end if;
  if p_punto_venta is null or p_punto_venta not between 1 and 99999 or p_numero is null or p_numero < 1 then
    raise exception 'Revisá el punto de venta y el número de la factura original.' using errcode = 'check_violation';
  end if;
  -- También la pendiente: ARCA pudo haberla autorizado sin que llegara la respuesta.
  if exists (select 1 from comercial.facturas f
              where f.ambiente = v_config.ambiente and f.cuit_emisor = v_config.cuit_emisor
                and f.codigo_arca = v_codigo and f.punto_venta = p_punto_venta and f.numero = p_numero
                and f.estado in ('PENDIENTE', 'AUTORIZADA')) then
    raise exception 'Esa factura se emitió desde la app: anulala desde su pedido, con «Anular con nota de crédito». Si está pendiente, primero reintentala.'
      using errcode = 'check_violation';
  end if;
  return jsonb_build_object('ambiente', v_config.ambiente, 'cuit_emisor', v_config.cuit_emisor,
                            'punto_venta', p_punto_venta, 'codigo_arca', v_codigo, 'numero', p_numero);
end;
$$;

comment on function comercial.consulta_factura_externa(uuid, text, integer, integer) is
  'Valida quién pide la nota de crédito y arma la consulta a ARCA por la factura original. No escribe nada.';

create function comercial.preparar_nota_credito_externa(
  p_emisor_id uuid, p_cliente_id uuid, p_tipo text, p_punto_venta integer, p_numero integer, p_fecha date,
  p_importe numeric, p_motivo text, p_consulta jsonb, p_clave text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- Vuelve a validar rol, emisor y que no sea una factura de la app.
  v_c        jsonb := comercial.consulta_factura_externa(p_emisor_id, p_tipo, p_punto_venta, p_numero);
  v_g        jsonb := p_consulta -> 'FECompConsultarResult' -> 'ResultGet';
  v_ambiente comercial.ambiente_fiscal_enum := (v_c ->> 'ambiente')::comercial.ambiente_fiscal_enum;
  v_cliente  comercial.clientes%rowtype;
  v_punto    integer;
  v_total    numeric(16,2);
  v_fecha    date;
  v_doc_tipo integer;
  v_doc_nro  text;
  v_items    jsonb;
  v_alic     jsonb;
  v_neto     numeric(16,2);
  v_iva      numeric(16,2);
  v_tasa     numeric;
  v_externa  uuid;
  v_previas  numeric;
  v_nc       uuid;
begin
  if not comercial.fn_clave_arca_valida(p_clave) then
    raise exception 'La factura original la verifica la emisión con ARCA, no una llamada suelta.'
      using errcode = 'insufficient_privilege';
  end if;
  if length(btrim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Indicá el motivo de la nota de crédito.' using errcode = 'check_violation';
  end if;

  -- 1. ¿Existe, está aprobada y es la que se pidió?
  if v_g is null or jsonb_typeof(v_g) <> 'object' or coalesce(v_g ->> 'Resultado', '') <> 'A'
     or coalesce(v_g ->> 'CodAutorizacion', '') = '' then
    raise exception 'ARCA no encuentra autorizada la factura % %-%. Revisá emisor, tipo, punto de venta y número.',
      p_tipo, lpad(p_punto_venta::text, 5, '0'), lpad(p_numero::text, 8, '0') using errcode = 'check_violation';
  end if;
  if (v_g ->> 'CbteTipo')::integer is distinct from (v_c ->> 'codigo_arca')::integer
     or (v_g ->> 'PtoVta')::integer is distinct from p_punto_venta
     or (v_g ->> 'CbteDesde')::bigint is distinct from p_numero::bigint then
    raise exception 'ARCA respondió por otro comprobante.' using errcode = 'check_violation';
  end if;
  v_total := (v_g ->> 'ImpTotal')::numeric;
  v_fecha := to_date(v_g ->> 'CbteFch', 'YYYYMMDD');
  if p_fecha is distinct from v_fecha then
    raise exception 'Según ARCA esa factura es del %, no del %.',
      to_char(v_fecha, 'DD/MM/YYYY'), coalesce(to_char(p_fecha, 'DD/MM/YYYY'), '—') using errcode = 'check_violation';
  end if;
  if coalesce(v_g ->> 'MonId', 'PES') <> 'PES' then
    raise exception 'La factura original no está en pesos.' using errcode = 'check_violation';
  end if;
  if coalesce((v_g ->> 'ImpTotConc')::numeric, 0) + coalesce((v_g ->> 'ImpOpEx')::numeric, 0)
     + coalesce((v_g ->> 'ImpTrib')::numeric, 0) <> 0 then
    raise exception 'La factura original tiene importes no gravados, exentos u otros tributos: esa nota de crédito se hace en Holistor.'
      using errcode = 'check_violation';
  end if;

  -- 2. ¿Es del cliente elegido? Sin identificar en ARCA, vale el que se eligió.
  select * into v_cliente from comercial.clientes where id = p_cliente_id;
  if not found then
    raise exception 'Elegí el cliente.' using errcode = 'check_violation';
  end if;
  v_doc_tipo := coalesce((v_g ->> 'DocTipo')::integer, 99);
  v_doc_nro  := coalesce(nullif(ltrim(v_g ->> 'DocNro', '0'), ''), '0');
  -- El DNI va en el medio del CUIT o CUIL: 20-30111222-3 es el 30111222.
  if v_doc_nro <> '0' and v_doc_nro <> ltrim(v_cliente.numero_documento, '0')
     and not (length(v_doc_nro) = 11 and v_cliente.tipo_documento = 'DNI'
              and substr(v_doc_nro, 3, 8) = lpad(v_cliente.numero_documento, 8, '0'))
     and not (v_doc_tipo = 96 and v_cliente.tipo_documento in ('CUIT', 'CUIL')
              and substr(v_cliente.numero_documento, 3, 8) = lpad(v_doc_nro, 8, '0')) then
    raise exception 'Según ARCA la factura es del documento %, y % tiene %.',
      v_doc_nro, v_cliente.razon_social, v_cliente.numero_documento using errcode = 'check_violation';
  end if;

  -- 3. Importe: hasta lo que queda de la original.
  perform pg_advisory_xact_lock(hashtextextended(
    'nc_externa|' || (v_c ->> 'cuit_emisor') || '|' || (v_c ->> 'codigo_arca') || '|' || p_punto_venta || '|' || p_numero, 0));
  insert into comercial.facturas_externas (ambiente, cuit_emisor, tipo, codigo_arca, punto_venta, numero, fecha, importe_total, respuesta_arca)
  values (v_ambiente, v_c ->> 'cuit_emisor', p_tipo, (v_c ->> 'codigo_arca')::integer, p_punto_venta, p_numero, v_fecha, v_total, p_consulta)
  on conflict (ambiente, cuit_emisor, codigo_arca, punto_venta, numero) do nothing;
  select id into v_externa from comercial.facturas_externas
   where ambiente = v_ambiente and cuit_emisor = v_c ->> 'cuit_emisor'
     and codigo_arca = (v_c ->> 'codigo_arca')::integer and punto_venta = p_punto_venta and numero = p_numero;

  if exists (select 1 from comercial.facturas where factura_externa_id = v_externa and estado = 'PENDIENTE') then
    raise exception 'Ya hay una nota de crédito en curso para esa factura: reintentala desde la lista.'
      using errcode = 'unique_violation';
  end if;
  select coalesce(sum(importe_total), 0) into v_previas
    from comercial.facturas where factura_externa_id = v_externa and estado = 'AUTORIZADA';
  if p_importe is null or p_importe <= 0 or p_importe <> round(p_importe, 2) then
    raise exception 'Poné el importe de la nota de crédito, con IVA incluido.' using errcode = 'check_violation';
  end if;
  if p_importe > v_total - v_previas then
    raise exception 'El importe supera lo que queda de la factura: total %, notas de crédito ya emitidas %.', v_total, v_previas
      using errcode = 'check_violation';
  end if;

  -- 4. Neto e IVA. La total copia los de ARCA; la parcial, sobre el total con IVA.
  v_items := case jsonb_typeof(v_g -> 'Iva' -> 'AlicIva')
               when 'array'  then v_g -> 'Iva' -> 'AlicIva'
               when 'object' then jsonb_build_array(v_g -> 'Iva' -> 'AlicIva')
               else '[]'::jsonb end;
  select coalesce(jsonb_agg(jsonb_build_object('Id', (i ->> 'Id')::integer, 'BaseImp', (i ->> 'BaseImp')::numeric,
                                               'Importe', (i ->> 'Importe')::numeric, 'alicuota', t.tasa)), '[]'::jsonb),
         min(t.tasa)
    into v_alic, v_tasa
    from jsonb_array_elements(v_items) i
    left join (values (0), (2.5), (5), (10.5), (21), (27)) t(tasa)
      on comercial.alicuota_iva_arca(t.tasa) = (i ->> 'Id')::integer;

  if p_tipo = 'C' then
    v_neto := p_importe;
    v_iva  := 0;
    v_alic := '[]'::jsonb;
  elsif jsonb_array_length(v_alic) = 0 then
    raise exception 'ARCA no informó el IVA de la factura original.' using errcode = 'check_violation';
  elsif p_importe = v_total then
    v_neto := (v_g ->> 'ImpNeto')::numeric;
    v_iva  := (v_g ->> 'ImpIVA')::numeric;
  elsif jsonb_array_length(v_alic) > 1 or v_tasa is null then
    raise exception 'La factura tiene más de una alícuota de IVA: desde la app solo se puede acreditar entera.'
      using errcode = 'check_violation';
  else
    v_neto := round(p_importe / (1 + v_tasa / 100), 2);
    v_iva  := p_importe - v_neto;
    v_alic := jsonb_build_array((v_alic -> 0) || jsonb_build_object('BaseImp', v_neto, 'Importe', v_iva));
  end if;

  -- 5. La nota, en el punto de venta de la app.
  v_punto := comercial.punto_venta_de(p_emisor_id, 'MAYORISTA');
  insert into comercial.facturas (
    cliente_id, ambiente, cuit_emisor, tipo, codigo_arca, punto_venta, canal,
    receptor_doc_tipo, receptor_doc_numero, receptor_condicion_iva,
    importe_neto, importe_iva, importe_total, alicuotas,
    comprobante, factura_externa_id, motivo
  ) values (
    v_cliente.id, v_ambiente, v_c ->> 'cuit_emisor', p_tipo,
    comercial.codigo_comprobante_arca(p_tipo, 'NOTA_CREDITO'), v_punto, 'MAYORISTA',
    v_doc_tipo, v_doc_nro,
    coalesce(nullif((v_g ->> 'CondicionIVAReceptorId')::integer, 0), comercial.condicion_iva_arca(v_cliente.condicion_iva)),
    v_neto, v_iva, p_importe, v_alic,
    'NOTA_CREDITO', v_externa, btrim(p_motivo)
  ) returning id into v_nc;

  return comercial.fn_factura_para_arca(v_nc);
end;
$$;

comment on function comercial.preparar_nota_credito_externa(uuid, uuid, text, integer, integer, date, numeric, text, jsonb, text) is
  'Nota de crédito sobre una factura emitida fuera de la app. La llama la Edge Function con la respuesta de FECompConsultar y la '
  'clave de la emisión. Deja la nota PENDIENTE; el resto del camino es el de cualquier comprobante.';

-- Reintento de la que quedó en curso: no tiene pedido desde donde reintentarla.
create function comercial.reintentar_nota_credito_externa(p_factura_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not core.es_rol('ADMINISTRACION', 'GERENCIA', 'GERENCIA_PRODUCCION', 'VENTAS') then
    raise exception 'Emitir notas de crédito es de Administración, Gerencia, Gerencia de Producción o Ventas.'
      using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from comercial.facturas
                  where id = p_factura_id and factura_externa_id is not null and estado = 'PENDIENTE') then
    raise exception 'Esa nota de crédito no está en curso.' using errcode = 'check_violation';
  end if;
  return comercial.fn_factura_para_arca(p_factura_id);
end;
$$;

comment on function comercial.reintentar_nota_credito_externa(uuid) is
  'Devuelve la nota de crédito externa que quedó PENDIENTE para que la Edge Function la termine.';

revoke execute on function
  comercial.consulta_factura_externa(uuid, text, integer, integer),
  comercial.preparar_nota_credito_externa(uuid, uuid, text, integer, integer, date, numeric, text, jsonb, text),
  comercial.reintentar_nota_credito_externa(uuid)
from public, anon;
grant execute on function
  comercial.consulta_factura_externa(uuid, text, integer, integer),
  comercial.preparar_nota_credito_externa(uuid, uuid, text, integer, integer, date, numeric, text, jsonb, text),
  comercial.reintentar_nota_credito_externa(uuid)
to authenticated;

-- ===========================================================================
-- 4. Cuenta corriente: la nota externa no entra
-- ===========================================================================

-- Copia de la vigente (20260930150000) con un cambio: la segunda parte excluye
-- las notas sobre facturas externas. v_saldos_clientes no las sumaba.
create or replace view comercial.v_cuenta_corriente_clientes
with (security_invoker = true) as
select f.cliente_id, f.fecha, f.creado_en as momento, 'FACTURA' as movimiento, f.tipo as detalle_tipo,
       lpad(f.punto_venta::text, 4, '0') || '-' || lpad(coalesce(f.numero, 0)::text, 8, '0') as referencia,
       f.id as factura_id, null::uuid as cobro_id, f.importe_total as debe, 0::numeric as haber, f.ambiente::text as ambiente
  from comercial.facturas f
 where f.estado = 'AUTORIZADA' and f.comprobante = 'FACTURA'
union all
select f.cliente_id, f.fecha, f.creado_en, 'NOTA_CREDITO', f.tipo,
       lpad(f.punto_venta::text, 4, '0') || '-' || lpad(coalesce(f.numero, 0)::text, 8, '0'),
       f.id, null, 0, f.importe_total, f.ambiente::text
  from comercial.facturas f
 where f.estado = 'AUTORIZADA' and f.comprobante = 'NOTA_CREDITO' and f.factura_externa_id is null
union all
select c.cliente_id, c.fecha, c.registrado_en, 'COBRO', c.medio::text, coalesce(c.referencia, ''),
       null, c.id, 0, c.importe, null
  from comercial.cobros_cliente c
 where c.anulado_en is null;

-- ===========================================================================
-- 5. Tope del monotributo: la nota externa no descuenta
-- ===========================================================================

-- Copia de la vigente (20261217130000) con un cambio: excluye las notas sobre
-- facturas externas. La original no suma acá, así que su nota bajaría el
-- acumulado de más y atrasaría el aviso.
create or replace view comercial.v_facturado_emisores
with (security_invoker = true) as
select c.id as emisor_id, c.cuit_emisor, c.ambiente, c.tope_anual,
       coalesce(sum(case when f.comprobante = 'NOTA_CREDITO' then -f.importe_total else f.importe_total end), 0)
         as facturado_12_meses
  from comercial.configuracion_fiscal c
  left join comercial.facturas f
    on f.cuit_emisor = c.cuit_emisor and f.ambiente = c.ambiente and f.estado = 'AUTORIZADA'
   and f.factura_externa_id is null
   and f.fecha > (comercial.hoy() - interval '12 months')::date
 group by c.id;

comment on view comercial.v_facturado_emisores is
  'Lo que emitió cada emisor DESDE LA APP en los últimos 12 meses, menos sus notas de crédito. No ve lo emitido por otro lado, '
  'ni descuenta las notas sobre esas facturas.';
