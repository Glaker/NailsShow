-- ---------------------------------------------------------------------------
-- Propósito : El comprobante con que pagó un cliente (transferencia, depósito):
--             el archivo, los datos que verificó quien lo cargó y la factura o
--             el recibo que se hizo por ese pago.
-- Reglas    : RN-57 (la letra la decide la base), RN-50 (auditoría), RN-66 (nada
--             público), D-deuda-por-x-1, D-comprobante-pago-1. Pedido del
--             codirector técnico del 2026-12-29.
-- Fecha     : 2026-12-29
-- ---------------------------------------------------------------------------
--
-- Acá no se emite nada: la factura sale por preparar_factura_venta y el recibo
-- por registrar_recibo, con sus controles. Esta tabla guarda el respaldo y
-- evita que el mismo pago se cargue dos veces.

create table comercial.comprobantes_pago (
  id            uuid primary key default gen_random_uuid(),
  adjunto_ruta  text not null unique check (adjunto_ruta ~ '^[0-9a-f]{64}\.(pdf|jpg|png|webp)$'),
  destino       text not null check (destino in ('ATHENE', 'NAIL_SHOW', 'PAGO_FACIL')),
  pedido_id     uuid not null references comercial.pedidos (id),
  cliente_id    uuid not null references comercial.clientes (id),
  importe       numeric(14, 2) not null check (importe > 0),
  fecha         date not null,
  pagador       text check (length(pagador) between 1 and 200),
  pagador_cuit  text check (pagador_cuit ~ '^[0-9]{11}$'),
  banco         text check (length(banco) between 1 and 200),
  operacion     text check (length(operacion) between 1 and 100),
  leido         jsonb check (leido is null or (jsonb_typeof(leido) = 'object' and length(leido::text) <= 4000)),
  factura_id    uuid unique references comercial.facturas (id),
  cobro_id      uuid unique references comercial.cobros_cliente (id),
  verificado_por uuid not null default core.usuario_actual() references core.usuarios (id),
  verificado_en timestamptz not null default now(),
  constraint comprobantes_pago_un_documento check (num_nonnulls(factura_id, cobro_id) <= 1),
  constraint comprobantes_pago_segun_destino check (
    (cobro_id is null or destino = 'PAGO_FACIL') and (factura_id is null or destino <> 'PAGO_FACIL'))
);
comment on table comercial.comprobantes_pago is
  'D-comprobante-pago-1: comprobante con que pagó un cliente, con los datos verificados por una persona y la factura o el recibo que se hizo.';
comment on column comercial.comprobantes_pago.adjunto_ruta is
  'Documento en el almacén privado «comprobantes-pago»: SHA-256 del archivo y su extensión.';
comment on column comercial.comprobantes_pago.leido is
  'Lo que leyó el sistema del archivo, sin corregir. Lo que vale son las columnas, que verificó una persona.';
comment on column comercial.comprobantes_pago.pagador is
  'De quién es la cuenta que pagó. Puede no ser el cliente: el cliente lo elige quien carga.';
create index comprobantes_pago_pedido_idx on comercial.comprobantes_pago (pedido_id);
create index comprobantes_pago_cliente_idx on comercial.comprobantes_pago (cliente_id);
create index comprobantes_pago_verificado_por_idx on comercial.comprobantes_pago (verificado_por);
create index comprobantes_pago_operacion_idx on comercial.comprobantes_pago (operacion) where operacion is not null;
create index comprobantes_pago_pagador_cuit_idx on comercial.comprobantes_pago (pagador_cuit) where pagador_cuit is not null;

alter table comercial.comprobantes_pago enable row level security;
alter table comercial.comprobantes_pago force  row level security;
-- Se escribe solo por las funciones de abajo.
revoke all on comercial.comprobantes_pago from public, anon, authenticated;
grant select on comercial.comprobantes_pago to authenticated;
create policy comprobantes_pago_select_administracion on comercial.comprobantes_pago
  for select to authenticated
  using (core.es_rol('ADMINISTRACION', 'GERENCIA', 'GERENCIA_PRODUCCION', 'VENTAS', 'ADMINISTRADOR_SISTEMA'));
comment on policy comprobantes_pago_select_administracion on comercial.comprobantes_pago is
  'Los mismos que ven los cobros de clientes (D-clientes-cc-1).';
select core.adjuntar_auditoria('comercial.comprobantes_pago');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('comprobantes-pago', 'comprobantes-pago', false, 10485760,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);
-- Sin UPDATE ni DELETE: el archivo no se reemplaza ni se borra.
create policy comprobantes_pago_select_administracion on storage.objects
  for select to authenticated
  using (bucket_id = 'comprobantes-pago'
         and core.es_rol('ADMINISTRACION', 'GERENCIA', 'GERENCIA_PRODUCCION', 'VENTAS', 'ADMINISTRADOR_SISTEMA'));
create policy comprobantes_pago_insert_facturan on storage.objects
  for insert to authenticated
  with check (bucket_id = 'comprobantes-pago'
              and name ~ '^[0-9a-f]{64}\.(pdf|jpg|png|webp)$'
              and core.es_rol('ADMINISTRACION', 'GERENCIA', 'GERENCIA_PRODUCCION', 'VENTAS'));

-- ¿La factura o el recibo sigue en pie? Anulado, el comprobante se puede volver a usar.
create function comercial.documento_de_pago_vigente(p_factura_id uuid, p_cobro_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from comercial.cobros_cliente c where c.id = p_cobro_id and c.anulado_en is null)
      or exists (select 1 from comercial.facturas f
                  where f.id = p_factura_id and f.estado = 'AUTORIZADA' and f.ambiente = 'PRODUCCION'
                    and not exists (select 1 from comercial.facturas n
                                     where n.factura_asociada_id = f.id and n.estado = 'AUTORIZADA'
                                       and n.concepto = 'ANULACION'));
$$;
comment on function comercial.documento_de_pago_vigente(uuid, uuid) is
  'La factura (de producción) o el recibo de un comprobante de pago no está anulado.';
revoke execute on function comercial.documento_de_pago_vigente(uuid, uuid) from public, anon;
grant execute on function comercial.documento_de_pago_vigente(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Datos verificados. Va antes de emitir: si la emisión se corta, queda a la vista.
-- ---------------------------------------------------------------------------
create function comercial.guardar_comprobante_pago(
  p_adjunto text, p_destino text, p_pedido_id uuid, p_importe numeric, p_fecha date,
  p_pagador text default null, p_pagador_cuit text default null, p_banco text default null,
  p_operacion text default null, p_leido jsonb default null, p_otro_pago boolean default false)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_p   comercial.pedidos%rowtype;
  v_c   comercial.comprobantes_pago%rowtype;
  v_cli uuid;
  v_id  uuid;
  v_op  text := nullif(upper(regexp_replace(coalesce(p_operacion, ''), '\s', '', 'g')), '');
begin
  if not core.es_rol('ADMINISTRACION', 'GERENCIA', 'GERENCIA_PRODUCCION', 'VENTAS') then
    raise exception 'Cargar un comprobante de pago es de Administración, Gerencia, Gerencia de Producción o Ventas.'
      using errcode = 'insufficient_privilege';
  end if;
  if p_importe is null or p_importe <= 0 or p_importe <> round(p_importe, 2) then
    raise exception 'Poné cuánto pagó el cliente.' using errcode = 'check_violation';
  end if;
  if p_fecha is null or p_fecha > comercial.hoy() then
    raise exception 'La fecha del pago falta o es futura.' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'comprobantes-pago' and o.name = p_adjunto) then
    raise exception 'El archivo del comprobante no está guardado.' using errcode = 'check_violation';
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

  -- De a uno: el que llega segundo ve lo que guardó el primero.
  perform pg_advisory_xact_lock(hashtextextended('comercial.comprobantes_pago', 0));
  select * into v_c from comercial.comprobantes_pago where adjunto_ruta = p_adjunto for update;
  if comercial.documento_de_pago_vigente(v_c.factura_id, v_c.cobro_id) then
    raise exception 'Este comprobante ya se cargó y tiene su factura o recibo.' using errcode = 'check_violation';
  end if;
  -- Sin respuesta de ARCA la factura puede haber salido: antes de hacer otra cosa
  -- con este pago, se termina esa.
  if v_c.id is not null and v_c.destino <> 'PAGO_FACIL'
     and (v_c.pedido_id <> p_pedido_id or v_c.destino <> p_destino)
     and exists (select 1 from comercial.facturas f where f.pedido_id = v_c.pedido_id
                    and f.comprobante = 'FACTURA' and f.estado = 'PENDIENTE') then
    raise exception 'Este comprobante tiene una factura en curso en el pedido %: entrá con ese pedido y tocá «Reintentar».',
      (select numero from comercial.pedidos where id = v_c.pedido_id) using errcode = 'check_violation';
  end if;
  if not coalesce(p_otro_pago, false) and v_c.id is not null and v_c.verificado_por <> core.usuario_actual() then
    raise exception 'Este comprobante lo empezó a cargar % y no lo terminó.',
      (select nombre_completo from core.usuarios where id = v_c.verificado_por) using errcode = 'unique_violation';
  end if;

  -- La misma transferencia puede venir en otra captura. unique_violation: se
  -- puede seguir confirmando que es otro pago.
  if not coalesce(p_otro_pago, false) and (
       exists (select 1 from comercial.comprobantes_pago c
                where c.adjunto_ruta <> p_adjunto
                  and (c.operacion = v_op or (c.cliente_id = v_cli and c.importe = p_importe and c.fecha = p_fecha))
                  and (c.factura_id is null and c.cobro_id is null
                       or comercial.documento_de_pago_vigente(c.factura_id, c.cobro_id)))
    or exists (select 1 from comercial.cobros_cliente k
                where k.cliente_id = v_cli and k.anulado_en is null and k.importe = p_importe and k.fecha = p_fecha)
    or exists (select 1 from comercial.v_facturas_x_cuenta x
                where x.cliente_id = v_cli and x.es_pago and x.comprobante = 'FACTURA' and x.total = p_importe
                  and x.fecha between p_fecha and p_fecha + 15)
    or exists (select 1 from comercial.facturas f
                where f.cliente_id = v_cli and f.comprobante = 'FACTURA' and f.importe_total = p_importe
                  and f.fecha between p_fecha and p_fecha + 15
                  and comercial.documento_de_pago_vigente(f.id, null))) then
    raise exception 'Este cliente ya tiene cargado un pago igual, o ese número de operación ya se cargó.'
      using errcode = 'unique_violation';
  end if;

  insert into comercial.comprobantes_pago as c
    (adjunto_ruta, destino, pedido_id, cliente_id, importe, fecha, pagador, pagador_cuit, banco, operacion, leido)
  values (p_adjunto, p_destino, p_pedido_id, v_cli, p_importe, p_fecha, nullif(btrim(p_pagador), ''),
          nullif(regexp_replace(coalesce(p_pagador_cuit, ''), '\D', '', 'g'), ''), nullif(btrim(p_banco), ''), v_op, p_leido)
  on conflict (adjunto_ruta) do update
     set destino = excluded.destino, pedido_id = excluded.pedido_id, cliente_id = excluded.cliente_id,
         importe = excluded.importe, fecha = excluded.fecha, pagador = excluded.pagador,
         pagador_cuit = excluded.pagador_cuit, banco = excluded.banco, operacion = excluded.operacion,
         leido = coalesce(excluded.leido, c.leido), factura_id = null, cobro_id = null,
         verificado_por = core.usuario_actual(), verificado_en = now()
  returning id into v_id;
  return v_id;
end;
$$;
comment on function comercial.guardar_comprobante_pago(text, text, uuid, numeric, date, text, text, text, text, jsonb, boolean) is
  'D-comprobante-pago-1: guarda los datos que verificó la persona. Con un pago igual ya cargado pide p_otro_pago. No emite nada.';
revoke execute on function comercial.guardar_comprobante_pago(text, text, uuid, numeric, date, text, text, text, text, jsonb, boolean) from public, anon;
grant execute on function comercial.guardar_comprobante_pago(text, text, uuid, numeric, date, text, text, text, text, jsonb, boolean) to authenticated;

-- La factura ya autorizada por ARCA queda anotada en su comprobante.
create function comercial.asociar_comprobante_pago(p_id uuid, p_factura_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c comercial.comprobantes_pago%rowtype;
begin
  if not core.es_rol('ADMINISTRACION', 'GERENCIA', 'GERENCIA_PRODUCCION', 'VENTAS') then
    raise exception 'Cargar un comprobante de pago es de Administración, Gerencia, Gerencia de Producción o Ventas.'
      using errcode = 'insufficient_privilege';
  end if;
  select * into v_c from comercial.comprobantes_pago where id = p_id for update;
  if not found then
    raise exception 'No existe ese comprobante de pago.' using errcode = 'no_data_found';
  end if;
  if v_c.factura_id = p_factura_id then
    return;
  end if;
  if comercial.documento_de_pago_vigente(v_c.factura_id, v_c.cobro_id) then
    raise exception 'Este comprobante ya tiene su factura o recibo.' using errcode = 'check_violation';
  end if;
  -- La de Nail Show va por productos: puede no dar justo lo que se pagó.
  if not comercial.documento_de_pago_vigente(p_factura_id, null)
     or not exists (
       select 1 from comercial.facturas f
        where f.id = p_factura_id and f.pedido_id = v_c.pedido_id and f.cliente_id = v_c.cliente_id
          and f.comprobante = 'FACTURA'
          and case v_c.destino when 'ATHENE' then f.cuit_emisor = '30717978575' and f.importe_total = v_c.importe
                               when 'NAIL_SHOW' then f.cuit_emisor = '30715187821' else false end) then
    raise exception 'Esa factura no es de este pago: no coincide el pedido, la empresa o el importe, o está anulada.'
      using errcode = 'check_violation';
  end if;
  update comercial.comprobantes_pago set factura_id = p_factura_id, cobro_id = null where id = p_id;
end;
$$;
comment on function comercial.asociar_comprobante_pago(uuid, uuid) is
  'D-comprobante-pago-1: anota qué factura se hizo por el comprobante. Una vez hecho no cambia, salvo que se anule.';
revoke execute on function comercial.asociar_comprobante_pago(uuid, uuid) from public, anon;
grant execute on function comercial.asociar_comprobante_pago(uuid, uuid) to authenticated;

-- Pago Fácil: el recibo y su comprobante, en la misma transacción. Dos personas
-- con el mismo comprobante no hacen dos recibos.
create function comercial.recibo_de_comprobante(p_id uuid, p_observacion text default null, p_fuera_del_saldo boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c comercial.comprobantes_pago%rowtype;
  v_r jsonb;
begin
  if not core.es_rol('ADMINISTRACION', 'GERENCIA', 'GERENCIA_PRODUCCION', 'VENTAS') then
    raise exception 'Cargar un recibo es de Administración, Gerencia, Gerencia de Producción o Ventas.'
      using errcode = 'insufficient_privilege';
  end if;
  select * into v_c from comercial.comprobantes_pago where id = p_id for update;
  if not found or v_c.destino <> 'PAGO_FACIL' then
    raise exception 'Ese comprobante no va con recibo.' using errcode = 'check_violation';
  end if;
  if comercial.documento_de_pago_vigente(v_c.factura_id, v_c.cobro_id) then
    raise exception 'Este comprobante ya tiene su factura o recibo.' using errcode = 'check_violation';
  end if;
  v_r := comercial.registrar_recibo(v_c.pedido_id, v_c.importe, v_c.fecha, p_observacion, p_fuera_del_saldo);
  if (v_r ->> 'cliente_id')::uuid <> v_c.cliente_id then
    raise exception 'El pedido cambió de cliente después de verificar el comprobante: verificalo de nuevo.'
      using errcode = 'check_violation';
  end if;
  update comercial.comprobantes_pago set cobro_id = (v_r ->> 'recibo_id')::uuid, factura_id = null where id = p_id;
  return v_r;
end;
$$;
comment on function comercial.recibo_de_comprobante(uuid, text, boolean) is
  'D-comprobante-pago-1: registra el recibo por lo verificado en el comprobante y lo deja asociado.';
revoke execute on function comercial.recibo_de_comprobante(uuid, text, boolean) from public, anon;
grant execute on function comercial.recibo_de_comprobante(uuid, text, boolean) to authenticated;

create view comercial.v_comprobantes_pago with (security_invoker = true) as
select c.*, p.numero as pedido_numero, cl.razon_social as cliente, u.nombre_completo as verificado_nombre,
       f.tipo as factura_tipo, f.punto_venta as factura_punto_venta, f.numero as factura_numero,
       comercial.documento_de_pago_vigente(c.factura_id, c.cobro_id) as tiene_documento
  from comercial.comprobantes_pago c
  join comercial.pedidos p on p.id = c.pedido_id
  join comercial.clientes cl on cl.id = c.cliente_id
  left join core.usuarios u on u.id = c.verificado_por
  left join comercial.facturas f on f.id = c.factura_id;
comment on view comercial.v_comprobantes_pago is
  'Comprobantes de pago de clientes con su factura o recibo. «tiene_documento» falso: se verificó y falta emitir, o se anuló.';
revoke all on comercial.v_comprobantes_pago from public, anon, authenticated;
grant select on comercial.v_comprobantes_pago to authenticated;
