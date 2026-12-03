-- ---------------------------------------------------------------------------
-- Propósito : Que Gerencia (Virginia Arleo, Jorge Bakas) pueda dar de alta
--             productos nuevos en el catálogo. Solo el alta: editar un
--             producto existente sigue siendo de Dirección Técnica, Gerencia
--             de Producción y el administrador del sistema
--             (productos_update_tecnicos). Política aparte, sin tocar
--             productos_insert_tecnicos (20260911120000).
-- Reglas    : §3.3 (matriz de permisos), RN-50 (el alta queda en
--             core.auditoria por trg_auditar_productos). Pedido del
--             codirector técnico del 2026-12-03.
-- Fecha     : 2026-12-03
-- ---------------------------------------------------------------------------

create policy productos_insert_gerencia on gmp.productos
  for insert to authenticated
  with check (core.es_rol('GERENCIA'));

comment on policy productos_insert_gerencia on gmp.productos is
  '§3.3: Gerencia da de alta productos nuevos (pedido del 2026-12-03). Editar sigue siendo de los técnicos.';
