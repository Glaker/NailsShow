-- Propósito: 1. qué productos puede facturar cada emisor (Nail Show: siete);
--            2. cuando el pedido lleva otros, se propone al cliente un cambio
--               por el mismo importe; solo con su confirmación se emite la A o B;
--            3. lo confirmado es lo que se entrega: la X, la A/B, las reservas y
--               los pendientes de despacho salen de ahí. El pedido no se toca;
--            4. la X de un pedido acepta agregar y quitar productos y regalos, y
--               baja del stock lo que dice la X;
--            5. qué se facturó en la A/B y no se entregó con la X, y la nota de
--               crédito por eso.
-- Reglas:    RN-51 y RN-54 (el stock baja con la X, de lotes despachables),
--            RN-56 (lo emitido se corrige con nota). D-cambio-cliente-1.
-- Fecha:     2026-12-29

create or replace function pg_temp.parchar(p_fn text, p_de text, p_a text, p_veces integer)
returns void
language plpgsql
as $$
declare
  -- Sin retornos de carro: según desde dónde se aplicó, una función los tiene o no.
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
-- 1. Qué puede facturar cada emisor
-- ---------------------------------------------------------------------------
create table comercial.productos_habilitados (
  id           uuid primary key default gen_random_uuid(),
  cuit_emisor  text not null check (cuit_emisor ~ '^\d{11}$'),
  producto_id  uuid not null references gmp.productos (id),
  habilitado   boolean not null default true,
  cambiado_por uuid default core.usuario_actual() references core.usuarios (id),
  cambiado_en  timestamptz not null default now(),
  unique (cuit_emisor, producto_id)
);
comment on table comercial.productos_habilitados is
  'D-cambio-cliente-1: productos que un emisor puede poner en una A o B. Un emisor sin filas los puede todos. '
  'cambiado_por vacío: lo cargó la migración.';
create index productos_habilitados_producto_idx on comercial.productos_habilitados (producto_id);

create table comercial.cambios_pedido (
  id           uuid primary key default gen_random_uuid(),
  pedido_id    uuid not null references comercial.pedidos (id),
  cuit_emisor  text not null,
  estado       text not null default 'PROPUESTO' check (estado in ('PROPUESTO', 'CONFIRMADO', 'RECHAZADO', 'SIN_EFECTO')),
  -- Copiado de la X: solo dice qué lleva la A o B; lo que falta entregar sigue igual.
  desde_x      boolean not null default false,
  total        numeric(16,2) not null check (total > 0),
  creado_por   uuid not null default core.usuario_actual() references core.usuarios (id),
  creado_en    timestamptz not null default now(),
  resuelto_por uuid references core.usuarios (id),
  resuelto_en  timestamptz,
  nota         text,
  check ((estado = 'PROPUESTO') = (resuelto_en is null)),
  check ((resuelto_en is null) = (resuelto_por is null))
);
comment on table comercial.cambios_pedido is
  'D-cambio-cliente-1: productos que se le ofrecen al cliente en lugar de los del pedido, por el mismo importe. '
  'CONFIRMADO: el cliente aceptó y es lo que se entrega y se factura. El pedido queda como lo pidió, para la demanda.';
create unique index cambios_pedido_propuesto_uno on comercial.cambios_pedido (pedido_id) where estado = 'PROPUESTO';
create unique index cambios_pedido_confirmado_uno on comercial.cambios_pedido (pedido_id, desde_x) where estado = 'CONFIRMADO';
create index cambios_pedido_pedido_idx on comercial.cambios_pedido (pedido_id);

create table comercial.cambios_pedido_renglones (
  id               uuid primary key default gen_random_uuid(),
  cambio_id        uuid not null references comercial.cambios_pedido (id),
  producto_id      uuid not null references gmp.productos (id),
  cantidad         numeric(14,4) not null check (cantidad > 0),
  precio_lista_iva numeric(16,4) not null,
  -- Sin escala: cantidad × precio tiene que dar el subtotal exacto.
  precio_iva       numeric not null check (precio_iva > 0),
  alicuota_iva     numeric(5,2) not null,
  subtotal_iva     numeric(16,2) not null check (subtotal_iva > 0),
  unique (cambio_id, producto_id)
);
create index cambios_pedido_renglones_producto_idx on comercial.cambios_pedido_renglones (producto_id);

create function comercial.fn_cambio_pedido_inmutable()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_table_name = 'cambios_pedido' and tg_op = 'UPDATE' then
    if (to_jsonb(new) - array['estado', 'resuelto_por', 'resuelto_en', 'nota'])
         = (to_jsonb(old) - array['estado', 'resuelto_por', 'resuelto_en', 'nota'])
     and ((old.estado = 'PROPUESTO' and new.estado in ('CONFIRMADO', 'RECHAZADO'))
          or (old.estado = 'CONFIRMADO' and new.estado = 'SIN_EFECTO'
              and (new.resuelto_por, new.resuelto_en) is not distinct from (old.resuelto_por, old.resuelto_en))) then
      return new;
    end if;
  end if;
  raise exception 'Lo que se le propuso al cliente no se edita: se hace otra propuesta.' using errcode = 'restrict_violation';
end;
$$;
revoke execute on function comercial.fn_cambio_pedido_inmutable() from public, anon, authenticated;
create trigger trg_cambios_pedido_inmutable before update or delete on comercial.cambios_pedido
  for each row execute function comercial.fn_cambio_pedido_inmutable();
create trigger trg_cambios_pedido_renglones_inmutable before update or delete on comercial.cambios_pedido_renglones
  for each row execute function comercial.fn_cambio_pedido_inmutable();

do $$
declare
  t text;
begin
  foreach t in array array['productos_habilitados', 'cambios_pedido', 'cambios_pedido_renglones'] loop
    execute format('alter table comercial.%I enable row level security', t);
    execute format('alter table comercial.%I force row level security', t);
    execute format('revoke all on comercial.%I from anon, authenticated', t);
    execute format('grant select on comercial.%I to authenticated', t);
    execute format('create policy %I on comercial.%I for select to authenticated using (core.rol() is not null)',
                   t || '_select_authenticated', t);
    execute format('comment on policy %I on comercial.%I is %L', t || '_select_authenticated', t,
                   '§3.3: lectura para todos los roles. Escriben solo las funciones de D-cambio-cliente-1.');
    perform core.adjuntar_auditoria(('comercial.' || t)::regclass);
  end loop;
end;
$$;

-- Los siete de Nail Show SRL.
do $$
declare
  v_n integer;
begin
  insert into comercial.productos_habilitados (cuit_emisor, producto_id)
  select '30715187821', p.id from gmp.productos p
   where p.codigo_interno in ('95', '99', '102', '103', '370', '391', '393') and p.tercero_id is null;
  get diagnostics v_n = row_count;
  if v_n <> 7 then
    raise exception 'Se esperaban 7 productos habilitados y hay %.', v_n;
  end if;
end;
$$;

create function comercial.fn_puede_facturar(p_cuit text, p_producto_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select not exists (select 1 from comercial.productos_habilitados h where h.cuit_emisor = p_cuit)
      or exists (select 1 from comercial.productos_habilitados h
                  where h.cuit_emisor = p_cuit and h.producto_id = p_producto_id and h.habilitado);
$$;
revoke execute on function comercial.fn_puede_facturar(text, uuid) from public, anon, authenticated;

create function comercial.habilitar_producto(p_cuit text, p_producto_id uuid, p_habilitado boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not core.es_rol('ADMINISTRACION', 'GERENCIA', 'ADMINISTRADOR_SISTEMA') then
    raise exception 'Los productos que factura cada empresa los cambia Administración o Gerencia.'
      using errcode = 'insufficient_privilege';
  end if;
  if not exists (select 1 from comercial.productos_habilitados where cuit_emisor = p_cuit) then
    raise exception 'Esa empresa puede facturar todos los productos.' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from gmp.productos where id = p_producto_id and tercero_id is null) then
    raise exception 'Ese producto no es de Nail Show.' using errcode = 'check_violation';
  end if;
  insert into comercial.productos_habilitados as h (cuit_emisor, producto_id, habilitado)
  values (p_cuit, p_producto_id, coalesce(p_habilitado, false))
  on conflict (cuit_emisor, producto_id) do update
     set habilitado = excluded.habilitado, cambiado_por = core.usuario_actual(), cambiado_en = now()
   where h.habilitado is distinct from excluded.habilitado;
end;
$$;
revoke execute on function comercial.habilitar_producto(text, uuid, boolean) from public, anon;
grant execute on function comercial.habilitar_producto(text, uuid, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Lo que se entrega y se factura: lo confirmado o, si no hay, el pedido
-- ---------------------------------------------------------------------------
create function comercial.fn_cambio_confirmado(p_pedido_id uuid)
returns uuid
language sql
stable
set search_path = ''
as $$
  -- El copiado de la X vale solo para la A o B (comercial.para_arca) y mientras haya una X.
  select c.id from comercial.cambios_pedido c
   where c.pedido_id = p_pedido_id and c.estado = 'CONFIRMADO'
     and (not c.desde_x
          or (coalesce(current_setting('comercial.para_arca', true), '') = '1'
              and exists (select 1 from comercial.facturas_x f
                           where f.pedido_id = p_pedido_id and f.anulada_en is null and f.comprobante = 'FACTURA' and not f.es_pago)))
   order by c.desde_x desc limit 1;
$$;

-- El precio de los renglones del pedido: lo que antes hacía renglones_por_facturar.
create function comercial.fn_precios_del_pedido(p_pedido_id uuid)
returns table (producto_id uuid, cantidad numeric, precio_unitario numeric, alicuota_iva numeric, lista numeric, precio numeric)
language sql
stable
set search_path = ''
as $$
  select r.producto_id, r.cantidad, r.precio_unitario, r.alicuota_iva,
         case when v.precio = r.precio_final and r.precio_base > v.precio then r.precio_base else v.precio end, v.precio
    from comercial.pedido_renglones r
    cross join lateral (select round(r.precio_unitario * (1 + r.alicuota_iva / 100), 4) as calculado) c
    cross join lateral (
      select case when abs(r.precio_final - c.calculado) < 0.02 then r.precio_final else c.calculado end as precio
    ) v
   where r.pedido_id = p_pedido_id and not r.anulado and r.precio_unitario is not null;
$$;

-- Lo que salió con las X vigentes, menos lo devuelto. «cobrado»: sin los regalos.
create function comercial.fn_entregado_x(p_pedido_id uuid)
returns table (producto_id uuid, cantidad numeric, cobrado numeric, importe numeric)
language sql
stable
set search_path = ''
as $$
  select d.producto_id, sum(d.cantidad),
         sum(greatest(d.cantidad - coalesce((select sum(g.cantidad) from comercial.facturas_x_renglones g
                                              where g.factura_id = f.id and g.producto_id = d.producto_id and g.subtotal = 0), 0), 0)),
         sum(round(d.cantidad * d.precio_iva, 2))
    from comercial.facturas_x f
    cross join lateral comercial.renglones_por_devolver_x(f.id) d
   where f.pedido_id = p_pedido_id and f.anulada_en is null and f.comprobante = 'FACTURA' and not f.es_pago
     and d.cantidad > 0
   group by d.producto_id;
$$;
revoke execute on function comercial.fn_cambio_confirmado(uuid), comercial.fn_precios_del_pedido(uuid),
  comercial.fn_entregado_x(uuid) from public, anon;
-- renglones_por_facturar corre con los permisos de quien la llama.
grant execute on function comercial.fn_cambio_confirmado(uuid), comercial.fn_precios_del_pedido(uuid) to authenticated;

create or replace function comercial.renglones_por_facturar(p_pedido_id uuid)
returns table (producto_id uuid, codigo text, descripcion text, pedido numeric, facturado numeric,
               precio_unitario numeric, alicuota_iva numeric, precio_lista_iva numeric,
               bonificacion_pct numeric, precio_iva numeric)
language sql
stable
set search_path = ''
as $$
  with renglones as (
    select p.* from comercial.fn_precios_del_pedido(p_pedido_id) p
     where comercial.fn_cambio_confirmado(p_pedido_id) is null
    union all
    select c.producto_id, c.cantidad, round(c.precio_iva / (1 + c.alicuota_iva / 100), 4), c.alicuota_iva,
           c.precio_lista_iva, c.precio_iva
      from comercial.cambios_pedido_renglones c
     where c.cambio_id = comercial.fn_cambio_confirmado(p_pedido_id)
  )
  select r.producto_id, pr.codigo_interno, pr.nombre, r.cantidad, coalesce(fx.cantidad, 0),
         r.precio_unitario, r.alicuota_iva, r.lista,
         round(case when r.lista > 0 then (1 - r.precio / r.lista) * 100 else 0 end, 2), r.precio
    from renglones r
    join gmp.productos pr on pr.id = r.producto_id
    left join (
      select fr.producto_id, sum(fr.cantidad) as cantidad
        from comercial.facturas_x f
        join comercial.facturas_x_renglones fr on fr.factura_id = f.id
       where f.pedido_id = p_pedido_id and f.anulada_en is null and not f.es_pago and f.comprobante = 'FACTURA'
       group by fr.producto_id
    ) fx on fx.producto_id = r.producto_id;
$$;

-- El descuento del pedido ya está en el precio confirmado: la X no lo repite al pie.
alter function comercial.fn_general_de_pedido(uuid) rename to fn_descuento_del_pedido;
create function comercial.fn_general_de_pedido(p_pedido_id uuid)
returns numeric
language sql
stable
set search_path = ''
as $$
  select case when comercial.fn_cambio_confirmado(p_pedido_id) is null
              then comercial.fn_descuento_del_pedido(p_pedido_id) else 0 end;
$$;
revoke execute on function comercial.fn_general_de_pedido(uuid) from public, anon, authenticated;

select pg_temp.parchar('comercial.fn_precios_x(uuid,numeric)',
  $q$r.cantidad as pedido,$q$, $q$coalesce(r.cantidad, f.pedido) as pedido,$q$, 1);
select pg_temp.parchar('comercial.fn_precios_x(uuid,numeric)',
  $q$      join comercial.pedido_renglones r
        on r.pedido_id = p_pedido_id and r.producto_id = f.producto_id and not r.anulado$q$,
  $q$      left join comercial.pedido_renglones r
        on r.pedido_id = p_pedido_id and r.producto_id = f.producto_id and not r.anulado
       and comercial.fn_cambio_confirmado(p_pedido_id) is null$q$, 1);
select pg_temp.parchar('comercial.fn_precios_x(uuid,numeric)',
  $q$<= greatest(2, b.precio_iva * 0.005) as cierra$q$,
  $q$<= greatest(2, b.precio_iva * 0.005) and comercial.fn_cambio_confirmado(p_pedido_id) is null as cierra$q$, 1);
select pg_temp.parchar('comercial.fn_renglones_impresos_x(uuid,numeric)',
  $q$'subtotal', round(x.cantidad * p.precio_lista * (1 - x.pct / 100), 2)$q$,
  $q$'subtotal', case when comercial.fn_cambio_confirmado(p_pedido_id) is null
                      then round(x.cantidad * p.precio_lista * (1 - x.pct / 100), 2) else f.subtotal_iva end$q$, 1);

-- Quien prepara o despacha ve lo confirmado.
create view comercial.v_renglones_entrega with (security_invoker = true) as
select r.pedido_id, r.producto_id, r.cantidad
  from comercial.pedido_renglones r
 where not r.anulado
   and not exists (select 1 from comercial.cambios_pedido c where c.pedido_id = r.pedido_id and c.estado = 'CONFIRMADO' and not c.desde_x)
union all
select c.pedido_id, r.producto_id, r.cantidad
  from comercial.cambios_pedido c
  join comercial.cambios_pedido_renglones r on r.cambio_id = c.id
 where c.estado = 'CONFIRMADO' and not c.desde_x;
comment on view comercial.v_renglones_entrega is
  'Lo que se entrega de cada pedido: lo que el cliente confirmó o, si no hubo cambio, lo pedido (D-cambio-cliente-1).';
revoke all on comercial.v_renglones_entrega from anon, authenticated;
grant select on comercial.v_renglones_entrega to authenticated;

do $$
declare
  v text;
  v_def text;
  v_nueva text;
begin
  foreach v in array array['v_pendientes_despacho', 'v_faltantes_pedido'] loop
    v_def := pg_get_viewdef(('comercial.' || v)::regclass);
    v_nueva := regexp_replace(v_def, 'FROM comercial\.pedido_renglones r(\s+)WHERE \(\(?NOT r\.anulado\)( AND)?',
      case v when 'v_pendientes_despacho' then 'FROM comercial.v_renglones_entrega r\1'
             else 'FROM comercial.v_renglones_entrega r\1WHERE (' end);
    if v_nueva = v_def then
      raise exception '% no es la esperada.', v;
    end if;
    execute format('create or replace view comercial.%I with (security_invoker = true) as %s', v, v_nueva);
  end loop;
end;
$$;

-- Lo que sale contra el pedido y lo que se aparta, también por lo confirmado. Lo que
-- entra de producción sigue siendo lo pedido.
select pg_temp.parchar('comercial.fn_movimiento_pt_pedido()',
  $q$    from comercial.pedido_renglones
   where pedido_id = v_pedido.id and producto_id = new.producto_id and not anulado;$q$,
  $q$    from (select e.pedido_id, e.producto_id, e.cantidad from comercial.v_renglones_entrega e
           where new.tipo <> 'ENTRADA_PRODUCCION'
          union all
          select r.pedido_id, r.producto_id, r.cantidad from comercial.pedido_renglones r
           where new.tipo = 'ENTRADA_PRODUCCION' and not r.anulado) l
   where pedido_id = v_pedido.id and producto_id = new.producto_id;$q$, 1);
select pg_temp.parchar('comercial.cambiar_reserva_pedido(uuid,uuid,uuid,numeric)',
  $q$    from comercial.pedido_renglones
   where pedido_id = p_pedido_id and producto_id = p_producto_id and not anulado;$q$,
  $q$    from comercial.v_renglones_entrega
   where pedido_id = p_pedido_id and producto_id = p_producto_id;$q$, 1);

-- Si el pedido vuelve a borrador o se cancela, lo acordado ya no corresponde.
create function comercial.fn_pedido_deja_sin_cambio()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update comercial.cambios_pedido
     set estado = 'RECHAZADO', resuelto_por = core.usuario_actual(), resuelto_en = now(),
         nota = format('El pedido pasó a %s.', new.estado)
   where pedido_id = new.id and estado = 'PROPUESTO';
  update comercial.cambios_pedido set estado = 'SIN_EFECTO', nota = format('El pedido pasó a %s.', new.estado)
   where pedido_id = new.id and estado = 'CONFIRMADO';
  return null;
end;
$$;
revoke execute on function comercial.fn_pedido_deja_sin_cambio() from public, anon, authenticated;
create trigger trg_pedido_deja_sin_cambio after update of estado on comercial.pedidos
  for each row when (new.estado in ('BORRADOR', 'CANCELADO') and old.estado is distinct from new.estado)
  execute function comercial.fn_pedido_deja_sin_cambio();

-- «Con faltantes» se mide contra lo que se entrega.
select pg_temp.parchar('comercial.cargar_factura_x(uuid,jsonb)',
  $q$exists (select 1 from comercial.pedido_renglones pr
                   where pr.pedido_id = p_pedido_id and not pr.anulado$q$,
  $q$exists (select 1 from comercial.v_renglones_entrega pr
                   where pr.pedido_id = p_pedido_id$q$, 1);

-- ---------------------------------------------------------------------------
-- 3. Proponer, confirmar, rechazar
-- ---------------------------------------------------------------------------
create function comercial.fn_exigir_pedido_sin_factura(p_pedido_id uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if exists (select 1 from comercial.facturas f
              where f.pedido_id = p_pedido_id and f.comprobante = 'FACTURA'
                and (f.estado = 'PENDIENTE'
                     or (f.estado = 'AUTORIZADA'
                         and not exists (select 1 from comercial.facturas nc
                                          where nc.concepto = 'ANULACION' and nc.factura_asociada_id = f.id
                                            and nc.estado = 'AUTORIZADA')))) then
    raise exception 'El pedido ya tiene una factura A o B, o está en curso: anulala con nota de crédito antes de cambiar los productos.'
      using errcode = 'check_violation';
  end if;
end;
$$;

create function comercial.fn_hay_x(p_pedido_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from comercial.facturas_x f where f.pedido_id = p_pedido_id and f.anulada_en is null
                                                        and f.comprobante = 'FACTURA' and not f.es_pago);
$$;

-- La X cobró un producto que no estaba en lo que había que entregar.
create function comercial.fn_x_distinta(p_pedido_id uuid)
returns boolean
language sql
stable
set search_path = ''
as $$
  select exists (select 1 from comercial.fn_entregado_x(p_pedido_id) x
                  where x.importe > 0
                    and not exists (select 1 from comercial.v_renglones_entrega e
                                     where e.pedido_id = p_pedido_id and e.producto_id = x.producto_id));
$$;

-- Pedido aprobado y, si ya salió, con su X: lo que salió no se cambia en el papel.
create function comercial.fn_exigir_pedido_cambiable(p_pedido_id uuid)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if not exists (select 1 from comercial.pedidos p where p.id = p_pedido_id and p.es_venta and p.eliminado_en is null
                                                      and p.estado in ('CONFIRMADO', 'EN_PRODUCCION', 'CUMPLIDO')) then
    raise exception 'Se cambian los productos de un pedido de venta aprobado.' using errcode = 'check_violation';
  end if;
  perform comercial.fn_exigir_pedido_sin_factura(p_pedido_id);
  if not comercial.fn_hay_x(p_pedido_id)
     and exists (select 1 from comercial.despachos_pt d where d.pedido_id = p_pedido_id and d.factura_x_id is null) then
    raise exception 'El pedido ya figura despachado: primero hacé la factura X de lo que salió.' using errcode = 'check_violation';
  end if;
end;
$$;
revoke execute on function comercial.fn_hay_x(uuid), comercial.fn_x_distinta(uuid), comercial.fn_exigir_pedido_cambiable(uuid)
  from public, anon, authenticated;

-- Lo que hace falta para sugerir: el pedido, lo que se puede ofrecer y con qué stock.
create function comercial.datos_cambio_pedido(p_pedido_id uuid, p_emisor_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_cuit    text;
  v_general numeric;
  v_dep     uuid;
begin
  if not core.es_rol('ADMINISTRACION', 'GERENCIA', 'GERENCIA_PRODUCCION', 'VENTAS') then
    raise exception 'Cambiar productos de una factura es de Administración, Gerencia, Gerencia de Producción o Ventas.'
      using errcode = 'insufficient_privilege';
  end if;
  select cuit_emisor into v_cuit from comercial.configuracion_fiscal where id = p_emisor_id;
  v_general := coalesce(comercial.fn_descuento_del_pedido(p_pedido_id), 0);
  v_dep := comercial.deposito_de_venta(p_pedido_id);
  return jsonb_build_object(
    'restringido', exists (select 1 from comercial.productos_habilitados h where h.cuit_emisor = v_cuit),
    'x_distinta', comercial.fn_x_distinta(p_pedido_id),
    'deposito', (select nombre from gmp.depositos where id = v_dep),
    'pedido', coalesce((
      select jsonb_agg(jsonb_build_object('producto_id', r.producto_id, 'codigo', p.codigo_interno, 'descripcion', p.nombre,
               'cantidad', r.cantidad, 'precio', r.precio, 'habilitado', comercial.fn_puede_facturar(v_cuit, r.producto_id))
               order by p.codigo_interno)
        from comercial.fn_precios_del_pedido(p_pedido_id) r join gmp.productos p on p.id = r.producto_id), '[]'::jsonb),
    'entregado', coalesce((
      select jsonb_agg(jsonb_build_object('producto_id', x.producto_id, 'codigo', p.codigo_interno, 'descripcion', p.nombre,
               'cantidad', x.cantidad, 'importe', x.importe, 'habilitado', comercial.fn_puede_facturar(v_cuit, x.producto_id))
               order by p.codigo_interno)
        from comercial.fn_entregado_x(p_pedido_id) x join gmp.productos p on p.id = x.producto_id
       where x.importe > 0), '[]'::jsonb),
    -- Precio de la lista mayorista con el descuento del pedido.
    'ofrecibles', coalesce((
      select jsonb_agg(jsonb_build_object('producto_id', p.id, 'codigo', p.codigo_interno, 'descripcion', p.nombre,
               'precio', coalesce(r.precio, round(l.precio_base * (1 - v_general / 100), 2)),
               'en_deposito', d.aca, 'en_total', d.todo) order by p.codigo_interno)
        from comercial.productos_habilitados h
        join gmp.productos p on p.id = h.producto_id
        left join comercial.v_lista_mayorista l on l.producto_id = p.id
        left join comercial.fn_precios_del_pedido(p_pedido_id) r on r.producto_id = p.id
        cross join lateral (
          select coalesce(sum(v.disponible) filter (where v.deposito_id = v_dep), 0)
                 + coalesce((select sum(s.cantidad - s.consumido) from comercial.reservas_pt s
                              where s.pedido_id = p_pedido_id and s.producto_id = p.id and not s.liberada), 0) as aca,
                 coalesce(sum(v.disponible), 0)
                 + coalesce((select sum(s.cantidad - s.consumido) from comercial.reservas_pt s
                              where s.pedido_id = p_pedido_id and s.producto_id = p.id and not s.liberada), 0) as todo
            from comercial.v_disponible_pt v where v.producto_id = p.id) d
       where h.cuit_emisor = v_cuit and h.habilitado and coalesce(r.precio, l.precio_base) > 0), '[]'::jsonb),
    'cambios', coalesce((
      select jsonb_agg(jsonb_build_object('id', c.id, 'estado', c.estado, 'desde_x', c.desde_x, 'total', c.total, 'creado_en', c.creado_en,
               'resuelto_en', c.resuelto_en, 'nota', c.nota,
               'resuelto_por', (select u.nombre_completo from core.usuarios u where u.id = c.resuelto_por),
               'renglones', (select jsonb_agg(jsonb_build_object('producto_id', r.producto_id, 'codigo', p.codigo_interno,
                                      'descripcion', p.nombre, 'cantidad', r.cantidad, 'subtotal', r.subtotal_iva)
                                      order by p.codigo_interno)
                               from comercial.cambios_pedido_renglones r join gmp.productos p on p.id = r.producto_id
                              where r.cambio_id = c.id)) order by c.creado_en desc)
        from comercial.cambios_pedido c where c.pedido_id = p_pedido_id), '[]'::jsonb));
end;
$$;

create function comercial.proponer_cambio(p_pedido_id uuid, p_emisor_id uuid, p_renglones jsonb default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cuit    text;
  v_empresa text;
  v_general numeric;
  v_total   numeric;
  v_suma    numeric;
  v_no      text;
  v_con_x   boolean;
  v_r       jsonb;
  v_id      uuid;
begin
  if not core.es_rol('ADMINISTRACION', 'GERENCIA', 'GERENCIA_PRODUCCION', 'VENTAS') then
    raise exception 'Proponer un cambio al cliente es de Administración, Gerencia, Gerencia de Producción o Ventas.'
      using errcode = 'insufficient_privilege';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('factura|' || p_pedido_id::text, 0));
  perform 1 from comercial.pedidos where id = p_pedido_id for update;
  perform comercial.fn_exigir_pedido_cambiable(p_pedido_id);
  select cuit_emisor, coalesce(razon_social, cuit_emisor) into v_cuit, v_empresa
    from comercial.configuracion_fiscal where id = p_emisor_id and vigente;
  if not found then
    raise exception 'Ese emisor no está vigente.' using errcode = 'check_violation';
  end if;
  if exists (select 1 from comercial.cambios_pedido where pedido_id = p_pedido_id and estado = 'PROPUESTO') then
    raise exception 'Ya hay una propuesta esperando la respuesta del cliente.' using errcode = 'unique_violation';
  end if;

  v_con_x := comercial.fn_hay_x(p_pedido_id);
  if v_con_x then
    -- La mercadería ya salió: la A o B lleva eso mismo.
    select jsonb_agg(jsonb_build_object('producto_id', x.producto_id, 'cantidad', x.cantidad, 'subtotal', x.importe)) into v_r
      from comercial.fn_entregado_x(p_pedido_id) x where x.importe > 0;
  else
    if jsonb_typeof(coalesce(p_renglones, 'null'::jsonb)) <> 'array' or jsonb_array_length(p_renglones) = 0 then
      raise exception 'Falta qué productos se le proponen al cliente.' using errcode = 'check_violation';
    end if;
    v_r := p_renglones;
    if exists (select 1 from jsonb_to_recordset(v_r) as t(producto_id uuid, cantidad numeric, subtotal numeric) where cantidad is null or cantidad <= 0 or cantidad <> trunc(cantidad)
                                                   or subtotal is null or subtotal <= 0 or subtotal <> round(subtotal, 2)
                                                   or producto_id is null)
       or (select count(*) <> count(distinct producto_id) from jsonb_to_recordset(v_r) as t(producto_id uuid, cantidad numeric, subtotal numeric)) then
      raise exception 'Revisá las cantidades y los importes de la propuesta.' using errcode = 'check_violation';
    end if;
  end if;

  if v_r is null then
    raise exception 'La factura X no tiene nada cobrado para facturar.' using errcode = 'check_violation';
  end if;
  select string_agg(coalesce(p.codigo_interno, '?'), ', ' order by p.codigo_interno) into v_no
    from jsonb_to_recordset(v_r) as t(producto_id uuid, cantidad numeric, subtotal numeric) left join gmp.productos p on p.id = t.producto_id
   where p.id is null or p.tercero_id is not null or not comercial.fn_puede_facturar(v_cuit, t.producto_id);
  if v_no is not null and v_con_x then
    raise exception 'La factura X ya entregó productos que % no puede facturar (%). Si no salieron, corregí la X; si salieron, no van en esta factura.',
      v_empresa, v_no using errcode = 'check_violation';
  elsif v_no is not null then
    raise exception '% no puede facturar: %.', v_empresa, v_no using errcode = 'check_violation';
  end if;

  v_general := coalesce(comercial.fn_descuento_del_pedido(p_pedido_id), 0);
  select sum(subtotal) into v_suma from jsonb_to_recordset(v_r) as t(producto_id uuid, cantidad numeric, subtotal numeric);
  if not v_con_x then
    select sum(round(r.cantidad * r.precio, 2)) into v_total from comercial.fn_precios_del_pedido(p_pedido_id) r;
    if v_suma is distinct from v_total then
      raise exception 'La propuesta suma % y el pedido %: tiene que ser el mismo importe.', v_suma, v_total
        using errcode = 'check_violation';
    end if;
    -- A precio de lista con el descuento del pedido, y hasta un 10 % más de bonificación.
    select string_agg(p.codigo_interno, ', ' order by p.codigo_interno) into v_no
      from jsonb_to_recordset(v_r) as t(producto_id uuid, cantidad numeric, subtotal numeric)
      join gmp.productos p on p.id = t.producto_id
      left join comercial.fn_precios_del_pedido(p_pedido_id) r on r.producto_id = t.producto_id
      left join comercial.v_lista_mayorista l on l.producto_id = t.producto_id
      cross join lateral (select coalesce(r.precio, round(l.precio_base * (1 - v_general / 100), 2)) as ref) x
     where x.ref is null or t.subtotal / t.cantidad not between x.ref * 0.9 - 0.01 and x.ref + 0.01;
    if v_no is not null then
      raise exception 'El precio de % se aleja más de 10 %% del de lista, o no tiene precio cargado.', v_no
        using errcode = 'check_violation';
    end if;
  end if;

  insert into comercial.cambios_pedido (pedido_id, cuit_emisor, desde_x, total) values (p_pedido_id, v_cuit, v_con_x, v_suma) returning id into v_id;
  insert into comercial.cambios_pedido_renglones
    (cambio_id, producto_id, cantidad, precio_lista_iva, precio_iva, alicuota_iva, subtotal_iva)
  select v_id, t.producto_id, t.cantidad, greatest(coalesce(r.lista, l.precio_base, 0), t.subtotal / t.cantidad),
         t.subtotal / t.cantidad, coalesce(r.alicuota_iva, l.alicuota_iva, 21), t.subtotal
    from jsonb_to_recordset(v_r) as t(producto_id uuid, cantidad numeric, subtotal numeric)
    left join comercial.fn_precios_del_pedido(p_pedido_id) r on r.producto_id = t.producto_id
    left join comercial.v_lista_mayorista l on l.producto_id = t.producto_id;
  return v_id;
end;
$$;

create function comercial.resolver_cambio(p_cambio_id uuid, p_confirma boolean, p_nota text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c     comercial.cambios_pedido%rowtype;
  v_dep   uuid;
  v_nota  text := nullif(btrim(p_nota), '');
  v_con_x boolean;
  r       record;
  v_toma  numeric;
begin
  if not core.es_rol('ADMINISTRACION', 'GERENCIA', 'GERENCIA_PRODUCCION', 'VENTAS') then
    raise exception 'Registrar la respuesta del cliente es de Administración, Gerencia, Gerencia de Producción o Ventas.'
      using errcode = 'insufficient_privilege';
  end if;
  select * into v_c from comercial.cambios_pedido where id = p_cambio_id;
  if not found or p_confirma is null then
    raise exception 'Esa propuesta no existe.' using errcode = 'check_violation';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('factura|' || v_c.pedido_id::text, 0));
  perform 1 from comercial.pedidos where id = v_c.pedido_id for update;
  select * into v_c from comercial.cambios_pedido where id = p_cambio_id for update;
  if v_c.estado not in ('PROPUESTO', 'CONFIRMADO') or (v_c.estado = 'CONFIRMADO' and p_confirma) then
    raise exception 'Esa propuesta ya tiene respuesta: recargá la página.' using errcode = 'check_violation';
  end if;

  if v_c.estado = 'PROPUESTO' and not p_confirma then
    update comercial.cambios_pedido set estado = 'RECHAZADO', resuelto_por = core.usuario_actual(), resuelto_en = now(), nota = v_nota
     where id = v_c.id;
    return;
  end if;

  perform comercial.fn_exigir_pedido_cambiable(v_c.pedido_id);
  v_con_x := comercial.fn_hay_x(v_c.pedido_id);
  if v_c.estado = 'CONFIRMADO' then
    if v_con_x then
      raise exception 'Ya salió mercadería con la factura X: corregí la X primero.' using errcode = 'check_violation';
    end if;
    update comercial.cambios_pedido set estado = 'SIN_EFECTO', nota = coalesce(v_nota, nota) where id = v_c.id;
  else
    if v_con_x and exists (
         select 1 from (select x.producto_id, x.cantidad from comercial.fn_entregado_x(v_c.pedido_id) x where x.importe > 0) x
           full join (select q.producto_id, q.cantidad from comercial.cambios_pedido_renglones q where q.cambio_id = v_c.id) q
             on q.producto_id = x.producto_id
          where x.cantidad is distinct from q.cantidad) then
      raise exception 'Mientras tanto se cargó una factura X con otros productos: rechazá esta propuesta y hacé otra.'
        using errcode = 'check_violation';
    end if;
    -- La X se anuló o el pedido cambió desde que se propuso.
    if not v_con_x and (v_c.desde_x or v_c.total is distinct from (
         select sum(round(pp.cantidad * pp.precio, 2)) from comercial.fn_precios_del_pedido(v_c.pedido_id) pp)) then
      raise exception 'El pedido o su factura X cambiaron desde esta propuesta: rechazala y hacé otra.' using errcode = 'check_violation';
    end if;
    update comercial.cambios_pedido set estado = 'SIN_EFECTO'
     where pedido_id = v_c.pedido_id and estado = 'CONFIRMADO' and (desde_x or not v_c.desde_x);
    update comercial.cambios_pedido set estado = 'CONFIRMADO', resuelto_por = core.usuario_actual(), resuelto_en = now(), nota = v_nota
     where id = v_c.id;
  end if;

  -- Lo apartado pasa a ser lo que se entrega. Con el pedido ya entregado no hay nada que apartar.
  if v_c.desde_x or (select entregado_en from comercial.pedidos where id = v_c.pedido_id) is not null then
    return;
  end if;
  v_dep := comercial.deposito_de_venta(v_c.pedido_id);
  perform pg_advisory_xact_lock(hashtext('comercial.enviar_venta'));
  update comercial.reservas_pt s
     set liberada = true, liberada_en = now(), liberada_por = core.usuario_actual(),
         motivo_liberacion = 'Cambió lo que se entrega del pedido.'
   where s.pedido_id = v_c.pedido_id and not s.liberada
     and s.producto_id in (select q.producto_id from comercial.reservas_pt q
                            where q.pedido_id = v_c.pedido_id and not q.liberada group by q.producto_id
                           having sum(q.cantidad - q.consumido)
                                  > coalesce((select sum(e.cantidad) from comercial.v_renglones_entrega e
                                               where e.pedido_id = v_c.pedido_id and e.producto_id = q.producto_id), 0));
  for r in
    select e.producto_id, sum(e.cantidad) - coalesce((select sum(s.cantidad - s.consumido) from comercial.reservas_pt s
                                 where s.pedido_id = v_c.pedido_id and s.producto_id = e.producto_id and not s.liberada), 0) as falta
      from comercial.v_renglones_entrega e where e.pedido_id = v_c.pedido_id group by e.producto_id
  loop
    v_toma := least(r.falta, coalesce((select d.disponible from comercial.v_disponible_pt d
                                        where d.deposito_id = v_dep and d.producto_id = r.producto_id), 0));
    if v_toma > 0 then
      insert into comercial.reservas_pt (producto_id, deposito_id, pedido_id, cantidad, observacion)
      values (r.producto_id, v_dep, v_c.pedido_id, v_toma, 'Cambio de productos acordado con el cliente.');
    end if;
  end loop;
end;
$$;

-- Lo facturado en la A/B que no se entregó con la X y, si hubo un cambio, al revés.
create function comercial.diferencias_factura(p_pedido_id uuid)
returns table (producto_id uuid, codigo text, descripcion text, facturado numeric, entregado numeric, factura_id uuid)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_f uuid;
begin
  if not core.es_rol('DESPACHO', 'VENTAS', 'ADMINISTRACION', 'GERENCIA_PRODUCCION', 'GERENCIA') then
    return;
  end if;
  select f.id into v_f from comercial.facturas f
   where f.pedido_id = p_pedido_id and f.comprobante = 'FACTURA' and f.estado = 'AUTORIZADA' and f.es_pago
     and not exists (select 1 from comercial.facturas nc where nc.concepto = 'ANULACION' and nc.factura_asociada_id = f.id
                                                           and nc.estado = 'AUTORIZADA')
   order by f.creado_en desc limit 1;
  if v_f is null or not exists (select 1 from comercial.facturas_x x where x.pedido_id = p_pedido_id and x.anulada_en is null
                                                                  and x.comprobante = 'FACTURA' and not x.es_pago) then
    return;
  end if;
  return query
    select p.id, p.codigo_interno, p.nombre, coalesce(a.cantidad, 0),
           case when coalesce(a.cantidad, 0) > coalesce(x.cobrado, 0)
                then least(coalesce(x.cantidad, 0), a.cantidad) else x.cobrado end, v_f
      from (select d.producto_id, d.cantidad from comercial.renglones_por_devolver(v_f) d) a
      full join comercial.fn_entregado_x(p_pedido_id) x on x.producto_id = a.producto_id
      join gmp.productos p on p.id = coalesce(a.producto_id, x.producto_id)
     where coalesce(a.cantidad, 0) > coalesce(x.cantidad, 0)
        or ((comercial.fn_x_distinta(p_pedido_id)
             or exists (select 1 from comercial.cambios_pedido c where c.pedido_id = p_pedido_id and c.estado = 'CONFIRMADO')) and coalesce(x.cobrado, 0) > coalesce(a.cantidad, 0))
     order by p.codigo_interno;
end;
$$;

revoke execute on function comercial.fn_exigir_pedido_sin_factura(uuid) from public, anon, authenticated;
revoke execute on function comercial.datos_cambio_pedido(uuid, uuid), comercial.proponer_cambio(uuid, uuid, jsonb),
  comercial.resolver_cambio(uuid, boolean, text), comercial.diferencias_factura(uuid) from public, anon;
grant execute on function comercial.datos_cambio_pedido(uuid, uuid), comercial.proponer_cambio(uuid, uuid, jsonb),
  comercial.resolver_cambio(uuid, boolean, text), comercial.diferencias_factura(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. La A o B: solo productos habilitados y con el cliente de acuerdo
-- ---------------------------------------------------------------------------
create function comercial.fn_validar_productos_factura(p_pedido_id uuid, p_cuit text)
returns void
language plpgsql
stable
set search_path = ''
as $$
declare
  v_no text;
begin
  if exists (select 1 from comercial.cambios_pedido where pedido_id = p_pedido_id and estado = 'PROPUESTO') then
    raise exception 'Falta la respuesta del cliente al cambio de productos.' using errcode = 'check_violation';
  end if;
  select string_agg(r.codigo, ', ' order by r.codigo) into v_no
    from comercial.fn_renglones_a_facturar(p_pedido_id) r where not comercial.fn_puede_facturar(p_cuit, r.producto_id);
  if v_no is not null then
    raise exception 'Esa empresa no puede facturar: %. Sacalos o proponele un cambio al cliente.', v_no
      using errcode = 'check_violation';
  end if;
  -- Con productos cambiados, la A o B no dice más de lo que ya salió.
  if comercial.fn_hay_x(p_pedido_id)
     and (comercial.fn_cambio_confirmado(p_pedido_id) is not null or comercial.fn_x_distinta(p_pedido_id)) then
    select string_agg(format('%s (salieron %s)', r.codigo, trim_scale(coalesce(x.cantidad, 0))), ', ' order by r.codigo) into v_no
      from comercial.fn_renglones_a_facturar(p_pedido_id) r
      left join comercial.fn_entregado_x(p_pedido_id) x on x.producto_id = r.producto_id
     where r.cantidad > coalesce(x.cantidad, 0);
    if v_no is not null then
      raise exception 'La factura X entregó otra cosa: %. Hacé la factura con lo que salió.', v_no using errcode = 'check_violation';
    end if;
  end if;
end;
$$;
revoke execute on function comercial.fn_validar_productos_factura(uuid, text) from public, anon, authenticated;
select pg_temp.parchar('comercial.preparar_factura(uuid,uuid)',
  $q$  v_punto := comercial.punto_venta_de(v_config.id, v_canal);$q$,
  $q$  if v_pedido.es_venta then
    -- También sin pasar por preparar_factura_venta.
    perform set_config('comercial.para_arca', '1', true);
    perform comercial.fn_validar_productos_factura(p_pedido_id, v_config.cuit_emisor);
  end if;

  v_punto := comercial.punto_venta_de(v_config.id, v_canal);$q$, 1);

select pg_temp.parchar('comercial.preparar_factura_venta(uuid,uuid,jsonb,date)',
  $q$  perform comercial.fn_fijar_cantidades_factura(p_pedido_id, p_cantidades);$q$,
  $q$  perform set_config('comercial.para_arca', '1', true);
  perform comercial.fn_fijar_cantidades_factura(p_pedido_id, p_cantidades);$q$, 1);

-- ---------------------------------------------------------------------------
-- 5. La X de un pedido, con los productos que salen de verdad
-- ---------------------------------------------------------------------------
-- Con p_pedido_id y p_renglones, la X lleva esos renglones (otros productos,
-- regalos al 100 %) y cargar_factura_x baja el stock por ellos.
select pg_temp.parchar('comercial.emitir_factura_x(uuid,jsonb,jsonb,text,uuid,text,text,numeric,jsonb)',
  $q$    if p_cantidades is null then
      raise exception 'Faltan las cantidades a facturar.' using errcode = 'check_violation';
    end if;$q$,
  $q$    perform set_config('comercial.para_arca', '', true);
    if exists (select 1 from comercial.cambios_pedido where pedido_id = p_pedido_id and estado = 'PROPUESTO') then
      raise exception 'Falta la respuesta del cliente al cambio de productos: registrala en la factura A o B.'
        using errcode = 'check_violation';
    end if;
    if p_cantidades is null and p_renglones is null then
      raise exception 'Faltan las cantidades a facturar.' using errcode = 'check_violation';
    end if;
  end if;

  if p_pedido_id is not null and p_renglones is null then$q$, 1);
-- Dos pantallas abiertas no bajan el stock dos veces.
select pg_temp.parchar('comercial.emitir_factura_x(uuid,jsonb,jsonb,text,uuid,text,text,numeric,jsonb)',
  $q$  select * into v_cliente from comercial.clientes where id = coalesce(v_pedido.cliente_id, p_cliente_id);$q$,
  $q$  if p_pedido_id is not null and p_renglones is not null and comercial.fn_hay_x(p_pedido_id) then
    if not exists (select 1 from comercial.renglones_por_facturar(p_pedido_id) x where x.pedido > x.facturado) then
      raise exception 'El pedido ya está todo facturado: para cambiar algo, corregí la factura X.' using errcode = 'check_violation';
    end if;
    if exists (select 1 from comercial.facturas_x f
                where f.pedido_id = p_pedido_id and f.anulada_en is null and f.comprobante = 'FACTURA' and not f.es_pago
                  and (select jsonb_agg(jsonb_build_array(q.codigo, trim_scale(q.cantidad), trim_scale(q.subtotal))
                                        order by q.codigo, q.cantidad, q.subtotal)
                         from comercial.facturas_x_renglones q where q.factura_id = f.id)
                      = (select jsonb_agg(jsonb_build_array(q.codigo, trim_scale(q.cantidad), trim_scale(q.subtotal))
                                          order by q.codigo, q.cantidad, q.subtotal)
                           from jsonb_to_recordset(v_renglones) q(codigo text, cantidad numeric, subtotal numeric))) then
      raise exception 'El pedido ya tiene una factura X igual: si querés cambiarla, corregila.' using errcode = 'unique_violation';
    end if;
  end if;

  select * into v_cliente from comercial.clientes where id = coalesce(v_pedido.cliente_id, p_cliente_id);$q$, 1);

-- ---------------------------------------------------------------------------
-- 6. Nota de crédito por lo que se facturó y no se entregó
-- ---------------------------------------------------------------------------
select pg_temp.parchar('comercial.concepto_de_nota_valido(text,text)',
  $q$'DEVOLUCION_FALLADA', 'AJUSTE_PRECIO')$q$, $q$'DEVOLUCION_FALLADA', 'AJUSTE_PRECIO', 'NO_ENTREGADO')$q$, 1);
select pg_temp.parchar('comercial.preparar_nota(uuid,jsonb)',
  $q$v_concepto in ('DEVOLUCION_UTIL', 'DEVOLUCION_FALLADA')$q$,
  $q$v_concepto in ('DEVOLUCION_UTIL', 'DEVOLUCION_FALLADA', 'NO_ENTREGADO')$q$, 1);
select pg_temp.parchar('comercial.emitir_nota_x(uuid,jsonb)',
  $q$if v_concepto = 'ANULACION' or$q$, $q$if v_concepto in ('ANULACION', 'NO_ENTREGADO') or$q$, 1);
