-- ---------------------------------------------------------------------------
-- Propósito : Guardar el documento (PDF o foto) del comprobante de un proveedor
--             junto con su carga, en un almacén privado.
-- Reglas    : RN-65 (recepción fiscal), RN-50 (auditoría), RN-66 (nada público),
--             invariante 1 (lo cargado no se cambia). Pedido de Administración
--             del 2026-12-17.
-- Fecha     : 2026-12-17
-- ---------------------------------------------------------------------------
--
-- El archivo se llama como su SHA-256: se puede comprobar en cualquier momento
-- que es el mismo que se cargó, y la auditoría de la fila guarda esa huella.
-- Subir el mismo archivo dos veces no lo duplica.
--
-- El archivo no se reemplaza ni se borra (sin políticas de UPDATE ni DELETE). Si
-- se adjuntó el equivocado, se anula el comprobante y se carga de nuevo, como
-- con cualquier otro dato.

alter table comercial.comprobantes_proveedor
  add column adjunto_ruta text,
  add constraint comprobantes_proveedor_adjunto
    check (adjunto_ruta ~ '^[0-9a-f]{64}\.(pdf|jpg|png|webp)$');

comment on column comercial.comprobantes_proveedor.adjunto_ruta is
  'Documento en el almacén privado «comprobantes-proveedor»: SHA-256 del archivo y su extensión. Nulo si se cargó sin adjunto.';

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('comprobantes-proveedor', 'comprobantes-proveedor', false, 10485760,
        array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']);

create policy comprobantes_proveedor_select_personal on storage.objects
  for select to authenticated
  using (bucket_id = 'comprobantes-proveedor' and core.rol() is not null and not core.es_rol('CLIENTE'));

-- Los mismos roles que cargan el comprobante (comprobantes_proveedor_insert_carga).
create policy comprobantes_proveedor_insert_carga on storage.objects
  for insert to authenticated
  with check (bucket_id = 'comprobantes-proveedor'
              and name ~ '^[0-9a-f]{64}\.(pdf|jpg|png|webp)$'
              and core.es_rol('ADMINISTRACION', 'GERENCIA', 'GERENCIA_PRODUCCION',
                              'DIRECCION_TECNICA', 'OPERARIO', 'CONTROL_CALIDAD'));
