-- Propósito: cerrar cuatro lecturas abiertas a cualquier sesión autenticada (incluida una
--            cuenta recién registrada sin rol y un CLIENTE del portal), ocultar el hash de la
--            clave de registro de Giorgio y sacar de la API un ayudante de DDL.
-- Reglas:    CLAUDE.md §3.3 (RLS: la política es la autoridad), §5 (privilegios mínimos),
--            RN-49 (usuario sin rol no ve nada de negocio); invariante 2 intacta (core.auditoria
--            no se toca).
-- Fecha:     2026-12-08
--
-- Hallazgos que corrige (probados contra la base alojada con set role authenticated y claims
-- sin rol / es_cliente, dentro de begin/rollback):
--   1. comercial.armados_pack (cantidades y depósito de cada armado de pack) y
--      comercial.pack_componentes: política `using (true)`, la leía cualquiera.
--   2. gmp.orden_sustituciones (motivo y órdenes con insumo sustituido): `using (true)`.
--   3. comercial.feriados: `using (true)`; el comentario de la política dice «público dentro de
--      la empresa», así que se alinea con el resto: cualquier rol interno.
--   4. core.giorgio_config tenía GRANT SELECT de tabla completa: la columna
--      clave_registro_sha256 quedaba legible para el Administrador del sistema. Hada ya la
--      excluye (20261113220100). Se iguala.
--   5. core.adjuntar_auditoria(regclass) (crea triggers con EXECUTE format) era ejecutable por
--      PUBLIC/anon/authenticated. No funciona sin ser dueño de la tabla, pero no tiene por qué
--      estar en la API: solo la usan las migraciones (corren como postgres, dueño de la función).
--
-- Lo que sigue funcionando: todos los roles internos (core.rol() no nulo) siguen leyendo las
-- cuatro tablas; el front de Giorgio no lee core.giorgio_config (usa giorgio_estado()).

alter policy armados_pack_select_autenticados on comercial.armados_pack
  using (core.rol() is not null);
alter policy pack_componentes_select_autenticados on comercial.pack_componentes
  using (core.rol() is not null);
alter policy orden_sustituciones_select_autenticados on gmp.orden_sustituciones
  using (core.rol() is not null);
alter policy feriados_select_todos on comercial.feriados
  using (core.rol() is not null);

revoke select on core.giorgio_config from authenticated;
grant select (id, unica, activo, tope_diario_usd, corte_proporcion, limite_diario_defecto,
              limites_por_rol, precios, cambiado_por, cambiado_en, tope_mensual_usd)
  on core.giorgio_config to authenticated;

revoke execute on function core.adjuntar_auditoria(regclass) from public, anon, authenticated;
