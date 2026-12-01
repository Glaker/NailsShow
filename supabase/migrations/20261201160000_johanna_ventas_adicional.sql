-- ---------------------------------------------------------------------------
-- Propósito : Johanna Ponce (DESPACHO, 20261124161300) suma VENTAS como rol
--             adicional: ve Ventas, Precios y descuentos y el stock de los
--             depósitos, además de Despacho. Pedido del codirector técnico
--             del 2026-12-01.
-- Reglas    : §3.3 (matriz de permisos), §4.1 del alcance (rol principal y
--             roles_adicionales), como 20261022150300.
-- Fecha     : 2026-12-01
-- ---------------------------------------------------------------------------
--
-- Por email y sin RAISE: en una base reconstruida desde cero la cuenta no
-- existe y esto no hace nada. Sin duplicar si ya lo tiene.

update core.usuarios
   set roles_adicionales = roles_adicionales || 'VENTAS'::core.rol_enum
 where email = 'nailshow.info@gmail.com'
   and not ('VENTAS' = any (roles_adicionales));
