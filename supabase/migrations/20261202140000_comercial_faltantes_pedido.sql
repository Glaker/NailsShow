-- ---------------------------------------------------------------------------
-- Propósito : No perder de vista lo que un pedido de venta no llevó (pedido
--             de Ventas, 2026-12-02). Cuando la factura X sale con menos que
--             el pedido, el pedido queda CUMPLIDO y la diferencia se perdía.
--             · comercial.v_faltantes_pedido: por pedido despachado con
--               factura y por producto, lo pedido menos lo facturado (sin las
--               facturas anuladas), con lo disponible en el depósito del
--               pedido y en todos. No se guarda: se calcula de lo que ya está,
--               así una factura actualizada o anulada lo corrige sola.
--             · comercial.faltantes_resueltos: qué se hizo con cada faltante:
--               AGREGADO a otro pedido del cliente, o DESCARTADO. Una fila por
--               pedido y producto; no se edita ni se borra («descartar» lo
--               saca de la lista, pero queda quién, cuándo y por qué).
-- Reglas    : Invariante 1 (no se borra), RN-50 (auditado), D-factura-x-1.
--             Lo pidió Ventas (Mati) el 2026-12-02; lo aprobó el codirector
--             técnico.
-- Fecha     : 2026-12-02
-- ---------------------------------------------------------------------------

create table comercial.faltantes_resueltos (
  id                uuid primary key default gen_random_uuid(),
  pedido_id         uuid not null references comercial.pedidos(id),
  producto_id       uuid not null references gmp.productos(id),
  accion            text not null check (accion in ('AGREGADO', 'DESCARTADO')),
  pedido_destino_id uuid references comercial.pedidos(id),
  motivo            text check (motivo is null or btrim(motivo) <> ''),
  resuelto_por      uuid not null references core.usuarios(id) default core.usuario_actual(),
  resuelto_en       timestamptz not null default now(),
  constraint faltantes_resueltos_destino check ((accion = 'AGREGADO') = (pedido_destino_id is not null)),
  constraint faltantes_resueltos_unico unique (pedido_id, producto_id)
);

select core.adjuntar_auditoria('comercial.faltantes_resueltos');

comment on table comercial.faltantes_resueltos is
  'Qué se hizo con lo que un pedido despachado no llevó: AGREGADO a otro pedido o DESCARTADO. No se edita ni se borra (invariante 1).';

create function comercial.fn_faltante_resuelto()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.resuelto_por := core.usuario_actual();
  new.resuelto_en := now();
  if new.pedido_destino_id is not null and not exists (
       select 1 from comercial.pedidos d
        where d.id = new.pedido_destino_id and d.es_venta and d.eliminado_en is null
          and d.id <> new.pedido_id) then
    raise exception 'El pedido al que se agrega tiene que ser otro pedido de venta vigente.'
      using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create trigger trg_faltante_resuelto
  before insert on comercial.faltantes_resueltos
  for each row execute function comercial.fn_faltante_resuelto();

alter table comercial.faltantes_resueltos enable row level security;
alter table comercial.faltantes_resueltos force  row level security;

grant select on comercial.faltantes_resueltos to authenticated;
grant insert (pedido_id, producto_id, accion, pedido_destino_id, motivo)
  on comercial.faltantes_resueltos to authenticated;

create policy faltantes_resueltos_select_comercial on comercial.faltantes_resueltos
  for select to authenticated
  using (core.es_rol('VENTAS', 'ADMINISTRACION', 'GERENCIA', 'DESPACHO', 'GERENCIA_PRODUCCION'));
comment on policy faltantes_resueltos_select_comercial on comercial.faltantes_resueltos is
  'Ventas, Despacho, Administración y Gerencia los resuelven; Gerencia de Producción mira qué falta producir.';

create policy faltantes_resueltos_insert_ventas on comercial.faltantes_resueltos
  for insert to authenticated
  with check (core.es_rol('VENTAS', 'ADMINISTRACION', 'GERENCIA', 'DESPACHO'));
comment on policy faltantes_resueltos_insert_ventas on comercial.faltantes_resueltos is
  'Agregar a otro pedido o descartar es de quien vende: Ventas, Despacho, Administración, Gerencia. Sin UPDATE ni DELETE (invariante 1).';

create view comercial.v_faltantes_pedido with (security_invoker = true) as
with ped as (
  select p.id, p.numero, p.cliente, p.cliente_id, p.deposito_origen_id,
         max(f.cargada_en) as despachado_en
    from comercial.pedidos p
    join comercial.facturas_x f on f.pedido_id = p.id and f.anulada_en is null
   where p.es_venta and p.eliminado_en is null and p.estado = 'CUMPLIDO'
   group by p.id
),
pedido as (
  select r.pedido_id, r.producto_id, sum(r.cantidad) as cantidad
    from comercial.pedido_renglones r
   where not r.anulado and r.pedido_id in (select id from ped)
   group by 1, 2
),
facturado as (
  select f.pedido_id, fr.producto_id, sum(fr.cantidad) as cantidad
    from comercial.facturas_x f
    join comercial.facturas_x_renglones fr on fr.factura_id = f.id
   where f.anulada_en is null and fr.producto_id is not null and f.pedido_id in (select id from ped)
   group by 1, 2
)
select ped.id as pedido_id, ped.numero, ped.cliente, ped.cliente_id, ped.deposito_origen_id,
       ped.despachado_en, pe.producto_id, pr.codigo_interno as codigo, pr.nombre as producto,
       pe.cantidad as pedido, coalesce(fa.cantidad, 0) as facturado,
       pe.cantidad - coalesce(fa.cantidad, 0) as faltante,
       coalesce((select sum(d.disponible) from comercial.v_disponible_pt d
                  where d.producto_id = pe.producto_id
                    and d.deposito_id = ped.deposito_origen_id), 0) as disponible_origen,
       coalesce((select sum(d.disponible) from comercial.v_disponible_pt d
                  where d.producto_id = pe.producto_id), 0) as disponible_total
  from ped
  join pedido pe on pe.pedido_id = ped.id
  left join facturado fa on fa.pedido_id = ped.id and fa.producto_id = pe.producto_id
  join gmp.productos pr on pr.id = pe.producto_id
 where pe.cantidad > coalesce(fa.cantidad, 0)
   and not exists (select 1 from comercial.faltantes_resueltos x
                    where x.pedido_id = ped.id and x.producto_id = pe.producto_id);

comment on view comercial.v_faltantes_pedido is
  'Lo que un pedido de venta despachado no llevó (pedido − facturado, sin anuladas) y todavía no se agregó a otro pedido ni se descartó; con lo disponible para completarlo.';

grant select on comercial.v_faltantes_pedido to authenticated;
