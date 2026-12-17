-- ---------------------------------------------------------------------------
-- Propósito : Emisores de factura con los datos que se imprimen, un punto de
--             venta por emisor y canal, canal guardado en cada factura, emisor
--             asociado a cada cuenta de fondos (para sugerir a nombre de quién
--             se factura) y tope anual del monotributo.
-- Reglas    : RN-55 (numeración por emisor, punto de venta y tipo), RN-57,
--             RN-66 (acá no van credenciales), RN-50. D-37 (decisiones de
--             Administración, 2026-12-16 y 2026-12-17).
-- Fecha     : 2026-12-17
-- ---------------------------------------------------------------------------
--
-- QUIÉN EMITE. Nail Show SRL y Athene del Plata SRL (Responsables Inscriptos)
-- y Nazarena Mariel Bakas (monotributo). Virginia Arleo no factura: lo que
-- decía 20260930150000 quedó corregido en D-37. Los emisores reales no se
-- cargan acá: se cargan desde la pantalla «Emisores».
--
-- UN PUNTO DE VENTA POR EMISOR Y CANAL. Dos canales del mismo emisor pueden
-- llevar el mismo número (hoy es así): no hay restricción que lo impida. La
-- numeración es una sola por CUIT, punto de venta y tipo de comprobante
-- (facturas_una_en_vuelo_idx y facturas_numero_unico_idx, sin cambios).
--
-- configuracion_fiscal.punto_venta se muda a comercial.puntos_venta y se
-- quita: dos lugares para el mismo dato terminan diciendo cosas distintas. Las
-- facturas guardan el suyo.

-- ===========================================================================
-- 1. Datos del emisor
-- ===========================================================================

alter table comercial.configuracion_fiscal
  add column nombre_fantasia     text,
  add column domicilio           text,
  add column localidad           text,
  add column codigo_postal       text,
  add column provincia           text,
  add column email               text,
  add column iibb                text,
  add column inicio_actividades  date,
  add column logo                text
    check (logo is null or logo ~ '^/[A-Za-z0-9._/-]+$'),
  add column tope_anual          numeric(16,2) check (tope_anual > 0),
  add constraint configuracion_fiscal_tope_monotributo
    check (tope_anual is null or condicion_iva = 'MONOTRIBUTO');

comment on table comercial.configuracion_fiscal is
  'Emisores de factura: ambiente, CUIT, condición frente al IVA y los datos que se imprimen. Uno vigente por CUIT, '
  'todos en el mismo ambiente. El punto de venta está en comercial.puntos_venta. Sin credenciales (RN-66).';
comment on column comercial.configuracion_fiscal.logo is
  'Ruta del logo dentro de public/ (por ejemplo /marca-nailshow.png). Nulo: la factura sale sin logo.';
comment on column comercial.configuracion_fiscal.tope_anual is
  'Tope anual de facturación de la categoría del monotributo. Se actualiza a mano. Solo avisa, no bloquea.';

-- El CUIT y el ambiente de un emisor no se cambian: se da de baja y se carga
-- otro. Así sus puntos de venta no quedan apuntando a un CUIT distinto.
revoke update on comercial.configuracion_fiscal from authenticated;
grant update (vigente, observacion, razon_social, condicion_iva, nombre_fantasia, domicilio, localidad,
              codigo_postal, provincia, email, iibb, inicio_actividades, logo, tope_anual)
  on comercial.configuracion_fiscal to authenticated;

-- ===========================================================================
-- 2. Puntos de venta por emisor y canal
-- ===========================================================================

create table comercial.puntos_venta (
  id           uuid primary key default gen_random_uuid(),
  emisor_id    uuid not null references comercial.configuracion_fiscal(id),
  canal        text not null check (canal in ('MAYORISTA', 'MINORISTA_EDUCADORES')),
  punto_venta  integer not null check (punto_venta between 1 and 99998),
  vigente      boolean not null default true,
  creado_en    timestamptz not null default now()
);

create unique index puntos_venta_uno_vigente_idx
  on comercial.puntos_venta (emisor_id, canal) where vigente;

comment on table comercial.puntos_venta is
  'Con qué punto de venta factura cada emisor en cada canal (RN-55). Uno vigente por par; dos canales pueden usar el '
  'mismo número. Cambiarlo deja el anterior como no vigente (comercial.fijar_punto_venta).';

alter table comercial.puntos_venta enable row level security;
alter table comercial.puntos_venta force  row level security;
grant select, insert on comercial.puntos_venta to authenticated;
grant update (vigente) on comercial.puntos_venta to authenticated;

create policy puntos_venta_select_authenticated on comercial.puntos_venta
  for select to authenticated using (core.rol() is not null);
comment on policy puntos_venta_select_authenticated on comercial.puntos_venta is
  'Todos los roles ven con qué punto de venta se factura, como en configuracion_fiscal.';
create policy puntos_venta_insert_sistema on comercial.puntos_venta
  for insert to authenticated with check (core.es_rol('ADMINISTRADOR_SISTEMA', 'GERENCIA'));
comment on policy puntos_venta_insert_sistema on comercial.puntos_venta is
  '§3.3 «Configurar parámetros fiscales y puntos de venta»: SYS, con GG como autoridad comercial.';
create policy puntos_venta_update_sistema on comercial.puntos_venta
  for update to authenticated
  using (core.es_rol('ADMINISTRADOR_SISTEMA', 'GERENCIA'))
  with check (core.es_rol('ADMINISTRADOR_SISTEMA', 'GERENCIA'));
comment on policy puntos_venta_update_sistema on comercial.puntos_venta is
  '§3.3: solo para dar de baja el anterior (única columna concedida: vigente).';

select core.adjuntar_auditoria('comercial.puntos_venta');

-- Lo que ya había: el mismo número en los dos canales.
insert into comercial.puntos_venta (emisor_id, canal, punto_venta)
select c.id, k.canal, c.punto_venta
  from comercial.configuracion_fiscal c
  cross join (values ('MAYORISTA'), ('MINORISTA_EDUCADORES')) k(canal);

alter table comercial.configuracion_fiscal drop column punto_venta;

create function comercial.fijar_punto_venta(p_emisor_id uuid, p_canal text, p_punto_venta integer)
returns void
language plpgsql
set search_path = ''
as $$
begin
  if not core.es_rol('ADMINISTRADOR_SISTEMA', 'GERENCIA') then
    raise exception 'Configurar puntos de venta es de Gerencia o del Administrador del sistema.'
      using errcode = 'insufficient_privilege';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('punto_venta|' || p_emisor_id::text || '|' || p_canal, 0));
  if exists (select 1 from comercial.puntos_venta
              where emisor_id = p_emisor_id and canal = p_canal and vigente and punto_venta = p_punto_venta) then
    return;
  end if;
  update comercial.puntos_venta set vigente = false
   where emisor_id = p_emisor_id and canal = p_canal and vigente;
  if p_punto_venta is not null then
    insert into comercial.puntos_venta (emisor_id, canal, punto_venta)
    values (p_emisor_id, p_canal, p_punto_venta);
  end if;
end;
$$;

comment on function comercial.fijar_punto_venta(uuid, text, integer) is
  'Cambia el punto de venta de un emisor en un canal: el anterior queda no vigente. Nulo: lo deja sin ninguno.';
revoke execute on function comercial.fijar_punto_venta(uuid, text, integer) from public, anon;
grant execute on function comercial.fijar_punto_venta(uuid, text, integer) to authenticated;

-- El punto de venta que corresponde a una venta de este canal (el de la
-- factura: MAYORISTA, EDUCADORES o MINORISTA).
create function comercial.punto_venta_de(p_emisor_id uuid, p_canal text)
returns integer
language plpgsql
stable
set search_path = ''
as $$
declare
  v_punto integer;
begin
  select punto_venta into v_punto from comercial.puntos_venta
   where emisor_id = p_emisor_id and vigente
     and canal = case p_canal when 'MAYORISTA' then 'MAYORISTA' else 'MINORISTA_EDUCADORES' end;
  if v_punto is null then
    raise exception '% no tiene punto de venta para %. Se carga en «Emisores».',
      coalesce((select razon_social from comercial.configuracion_fiscal where id = p_emisor_id), 'El emisor'),
      case p_canal when 'MAYORISTA' then 'Mayorista' else 'Minorista y educadores' end
      using errcode = 'check_violation';
  end if;
  return v_punto;
end;
$$;

revoke execute on function comercial.punto_venta_de(uuid, text) from public, anon;
grant execute on function comercial.punto_venta_de(uuid, text) to authenticated;

-- ===========================================================================
-- 3. Canal de cada factura
-- ===========================================================================
--
-- Los mismos valores que comercial.facturas_x.canal. Toda factura emitida
-- hasta hoy sale de un pedido, y un pedido es una venta mayorista.

alter table comercial.facturas
  add column canal text not null default 'MAYORISTA'
    check (canal in ('MAYORISTA', 'EDUCADORES', 'MINORISTA'));

comment on column comercial.facturas.canal is
  'Categoría de la venta. Se guarda aparte del punto de venta, que puede ser el mismo para todos los canales.';

-- Copia de la vigente (20261001160100, SECURITY DEFINER desde 20261016120000)
-- con un cambio: el punto de venta sale del canal y el canal se guarda.
create or replace function comercial.preparar_factura(p_pedido_id uuid, p_emisor_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_pedido   comercial.pedidos%rowtype;
  v_cliente  comercial.clientes%rowtype;
  v_config   comercial.configuracion_fiscal%rowtype;
  v_canal    text := 'MAYORISTA';
  v_punto    integer;
  v_factura  comercial.facturas%rowtype;
  v_clase    text;
  v_sin_precio integer;
  v_vigentes integer;
  v_neto     numeric(16,2);
  v_iva      numeric(16,2);
  v_alic     jsonb;
begin
  if not core.es_rol('ADMINISTRACION', 'GERENCIA', 'GERENCIA_PRODUCCION', 'VENTAS') then
    raise exception 'Emitir facturas es de Administración, Gerencia o Gerencia de Producción.'
      using errcode = 'insufficient_privilege';
  end if;

  select * into v_pedido from comercial.pedidos where id = p_pedido_id;
  if not found then
    raise exception 'El pedido no existe.';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('factura|' || p_pedido_id::text, 0));

  select * into v_factura from comercial.facturas
   where pedido_id = p_pedido_id and estado = 'PENDIENTE' and comprobante = 'FACTURA';
  if found then
    return comercial.fn_factura_para_arca(v_factura.id);
  end if;

  if exists (
       select 1 from comercial.facturas f
        where f.pedido_id = p_pedido_id and f.comprobante = 'FACTURA' and f.estado = 'AUTORIZADA'
          and not exists (select 1 from comercial.facturas nc
                           where nc.factura_asociada_id = f.id and nc.estado = 'AUTORIZADA')) then
    raise exception 'El pedido % ya tiene una factura autorizada. Para refacturarlo, anulala con una nota de crédito.', v_pedido.numero
      using errcode = 'unique_violation';
  end if;
  if v_pedido.estado in ('BORRADOR', 'CANCELADO') then
    raise exception 'No se factura un pedido en %.', v_pedido.estado using errcode = 'check_violation';
  end if;
  if v_pedido.cliente_id is null then
    raise exception 'El pedido % no tiene cliente del padrón: asignale uno con su condición frente al IVA.', v_pedido.numero
      using errcode = 'check_violation';
  end if;

  select * into v_cliente from comercial.clientes where id = v_pedido.cliente_id;
  if not v_cliente.activo then
    raise exception 'El cliente % está desactivado.', v_cliente.razon_social using errcode = 'check_violation';
  end if;

  select count(*) into v_sin_precio
    from comercial.pedido_renglones where pedido_id = p_pedido_id and not anulado and precio_unitario is null;
  if v_sin_precio > 0 then
    raise exception 'El pedido tiene % renglón(es) sin precio.', v_sin_precio using errcode = 'check_violation';
  end if;
  if not exists (select 1 from comercial.pedido_renglones where pedido_id = p_pedido_id and not anulado) then
    raise exception 'El pedido no tiene productos.' using errcode = 'check_violation';
  end if;

  if p_emisor_id is null then
    select count(*) into v_vigentes from comercial.configuracion_fiscal where vigente;
    if v_vigentes = 0 then
      raise exception 'No hay configuración fiscal vigente (ambiente y CUIT).';
    elsif v_vigentes > 1 then
      raise exception 'Hay % emisores vigentes: elegí a nombre de quién se factura.', v_vigentes
        using errcode = 'check_violation';
    end if;
    select * into v_config from comercial.configuracion_fiscal where vigente;
  else
    select * into v_config from comercial.configuracion_fiscal where id = p_emisor_id and vigente;
    if not found then
      raise exception 'Ese emisor no está vigente.' using errcode = 'check_violation';
    end if;
  end if;

  -- NUEVO: el punto de venta sale del canal. Un pedido es siempre mayorista.
  v_punto := comercial.punto_venta_de(v_config.id, v_canal);

  v_clase := comercial.clase_factura(v_config.condicion_iva, v_cliente.condicion_iva);

  with despachado as (
    select m.producto_id, coalesce(sum(-m.cantidad), 0) as cantidad
      from comercial.movimientos_pt m
     where m.documento_tipo = 'PEDIDO' and m.documento_id = p_pedido_id and m.tipo = 'SALIDA_VENTA'
     group by m.producto_id
  ),
  por_alicuota as (
    select r.alicuota_iva,
           round(sum(case when v_pedido.es_venta
                          then least(r.cantidad, coalesce(d.cantidad, 0))
                          else r.cantidad end * r.precio_unitario), 2) as base
      from comercial.pedido_renglones r
      left join despachado d on d.producto_id = r.producto_id
     where r.pedido_id = p_pedido_id and not r.anulado
     group by r.alicuota_iva
  ),
  calculado as (
    select alicuota_iva, base, round(base * alicuota_iva / 100, 2) as importe
      from por_alicuota where base > 0
  )
  select sum(base), sum(importe),
         jsonb_agg(jsonb_build_object(
           'Id', comercial.alicuota_iva_arca(alicuota_iva),
           'BaseImp', base, 'Importe', importe, 'alicuota', alicuota_iva)
           order by alicuota_iva)
    into v_neto, v_iva, v_alic
    from calculado;

  if coalesce(v_neto, 0) <= 0 then
    if v_pedido.es_venta then
      raise exception 'Del pedido % todavía no salió nada: la factura toma lo despachado.', v_pedido.numero
        using errcode = 'check_violation';
    end if;
    raise exception 'El pedido suma $0: no se factura.' using errcode = 'check_violation';
  end if;

  if v_clase = 'C' then
    v_neto := v_neto + v_iva;
    v_iva  := 0;
    v_alic := '[]'::jsonb;
  end if;

  insert into comercial.facturas (
    pedido_id, cliente_id, ambiente, cuit_emisor, tipo, codigo_arca, punto_venta, canal,
    receptor_doc_tipo, receptor_doc_numero, receptor_condicion_iva,
    importe_neto, importe_iva, importe_total, alicuotas
  ) values (
    p_pedido_id, v_cliente.id, v_config.ambiente, v_config.cuit_emisor, v_clase,
    comercial.codigo_comprobante_arca(v_clase, 'FACTURA'), v_punto, v_canal,
    comercial.tipo_documento_arca(v_cliente.tipo_documento), v_cliente.numero_documento,
    comercial.condicion_iva_arca(v_cliente.condicion_iva),
    v_neto, v_iva, v_neto + v_iva, v_alic
  ) returning * into v_factura;

  return comercial.fn_factura_para_arca(v_factura.id);
end;
$$;

-- Copia de la vigente (20260930150000, ídem): la nota de crédito lleva el
-- canal de su factura.
create or replace function comercial.preparar_nota_credito(p_factura_id uuid, p_motivo text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_f  comercial.facturas%rowtype;
  v_nc comercial.facturas%rowtype;
begin
  if not core.es_rol('ADMINISTRACION', 'GERENCIA', 'GERENCIA_PRODUCCION', 'VENTAS') then
    raise exception 'Emitir notas de crédito es de Administración, Gerencia, Gerencia de Producción o Ventas.'
      using errcode = 'insufficient_privilege';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('nota_credito|' || p_factura_id::text, 0));

  select * into v_f from comercial.facturas where id = p_factura_id;
  if not found then
    raise exception 'La factura no existe.';
  end if;

  -- Reintento: la pendiente vuelve tal cual.
  select * into v_nc from comercial.facturas
   where factura_asociada_id = p_factura_id and estado = 'PENDIENTE';
  if found then
    return comercial.fn_factura_para_arca(v_nc.id);
  end if;

  if length(btrim(coalesce(p_motivo, ''))) = 0 then
    raise exception 'Indicá por qué se anula la factura.' using errcode = 'check_violation';
  end if;
  if v_f.comprobante <> 'FACTURA' then
    raise exception 'Una nota de crédito no se anula con otra.' using errcode = 'check_violation';
  end if;
  if v_f.estado <> 'AUTORIZADA' then
    raise exception 'Solo se anula una factura autorizada (esta está %).', v_f.estado
      using errcode = 'check_violation';
  end if;
  if exists (select 1 from comercial.facturas
              where factura_asociada_id = p_factura_id and estado = 'AUTORIZADA') then
    raise exception 'La factura ya tiene una nota de crédito autorizada.' using errcode = 'unique_violation';
  end if;

  insert into comercial.facturas (
    pedido_id, cliente_id, ambiente, cuit_emisor, tipo, codigo_arca, punto_venta, canal,
    receptor_doc_tipo, receptor_doc_numero, receptor_condicion_iva,
    importe_neto, importe_iva, importe_total, alicuotas,
    comprobante, factura_asociada_id, motivo
  ) values (
    v_f.pedido_id, v_f.cliente_id, v_f.ambiente, v_f.cuit_emisor, v_f.tipo,
    comercial.codigo_comprobante_arca(v_f.tipo, 'NOTA_CREDITO'), v_f.punto_venta, v_f.canal,
    v_f.receptor_doc_tipo, v_f.receptor_doc_numero, v_f.receptor_condicion_iva,
    v_f.importe_neto, v_f.importe_iva, v_f.importe_total, v_f.alicuotas,
    'NOTA_CREDITO', v_f.id, btrim(p_motivo)
  ) returning * into v_nc;

  return comercial.fn_factura_para_arca(v_nc.id);
end;
$$;

-- ===========================================================================
-- 4. A qué emisor corresponde cada cuenta
-- ===========================================================================
--
-- Factura quien recibió el dinero. Se guarda el CUIT y no el id: el emisor de
-- homologación y el de producción son filas distintas.

alter table comercial.cuentas_fondos
  add column emisor_cuit text check (emisor_cuit is null or comercial.cuit_valido(emisor_cuit));

comment on column comercial.cuentas_fondos.emisor_cuit is
  'CUIT del emisor que factura lo que entra en esta cuenta. Solo sirve para sugerirlo al facturar (D-37).';

-- La columna nueva va al final (create or replace view no admite otra cosa).
create or replace view comercial.v_saldos_fondos
with (security_invoker = true) as
select c.id as cuenta_id, c.nombre, c.tipo, c.banco, c.numero, c.de_tercero, c.titular, c.moneda, c.activo,
       coalesce(sum(m.importe), 0)                         as saldo,
       max(m.fecha)                                        as ultimo_movimiento,
       (select max(k.fecha) from comercial.conciliaciones_fondos k where k.cuenta_id = c.id) as ultima_conciliacion,
       c.emisor_cuit
  from comercial.cuentas_fondos c
  left join comercial.movimientos_fondos m on m.cuenta_id = c.id
 group by c.id;

-- Los cobros que indican quién recibió el dinero de un pedido: los imputados
-- a una factura suya (se refactura) y los del cliente con saldo sin imputar.
-- Un cobro no se ata a un pedido, por eso los segundos son un indicio.
create view comercial.v_cobros_de_pedido
with (security_invoker = true) as
select p.id as pedido_id, c.id as cobro_id, c.fecha, c.importe, cf.nombre as cuenta, cf.emisor_cuit,
       exists (select 1 from comercial.imputaciones_cobro i
                 join comercial.facturas f on f.id = i.factura_id
                where i.cobro_id = c.id and f.pedido_id = p.id) as imputado
  from comercial.pedidos p
  join comercial.cobros_cliente c on c.cliente_id = p.cliente_id and c.anulado_en is null
  join comercial.cuentas_fondos cf on cf.id = c.cuenta_id
 where exists (select 1 from comercial.imputaciones_cobro i
                 join comercial.facturas f on f.id = i.factura_id
                where i.cobro_id = c.id and f.pedido_id = p.id)
    or c.importe > (select coalesce(sum(i.importe), 0) from comercial.imputaciones_cobro i where i.cobro_id = c.id);

comment on view comercial.v_cobros_de_pedido is
  'Cobros que sugieren a nombre de quién facturar un pedido (D-37). Orienta la elección, no la decide.';
grant select on comercial.v_cobros_de_pedido to authenticated;

-- ===========================================================================
-- 5. Facturado en los últimos 12 meses, contra el tope
-- ===========================================================================

create view comercial.v_facturado_emisores
with (security_invoker = true) as
select c.id as emisor_id, c.cuit_emisor, c.ambiente, c.tope_anual,
       coalesce(sum(case when f.comprobante = 'NOTA_CREDITO' then -f.importe_total else f.importe_total end), 0)
         as facturado_12_meses
  from comercial.configuracion_fiscal c
  left join comercial.facturas f
    on f.cuit_emisor = c.cuit_emisor and f.ambiente = c.ambiente and f.estado = 'AUTORIZADA'
   and f.fecha > (comercial.hoy() - interval '12 months')::date
 group by c.id;

comment on view comercial.v_facturado_emisores is
  'Lo que emitió cada emisor DESDE LA APP en los últimos 12 meses, menos notas de crédito. No ve lo emitido por otro lado.';
grant select on comercial.v_facturado_emisores to authenticated;

-- ===========================================================================
-- 6. Virginia no factura (D-37)
-- ===========================================================================

comment on column comercial.facturas_x.emisor_cuit is
  'CUIT que figura en el comprobante cargado: dos emisores pueden repetir número. No define quién factura '
  'electrónicamente (comercial.configuracion_fiscal).';
