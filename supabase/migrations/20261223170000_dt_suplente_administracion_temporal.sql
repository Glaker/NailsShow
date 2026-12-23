-- ---------------------------------------------------------------------------
-- Propósito : Rol adicional ADMINISTRACION, por el 2026-12-23, para la cuenta
--             de la Dirección Técnica suplente: revisar la facturación con las
--             mismas pantallas que Administración y con lo que haga registrado
--             a su propio nombre, en lugar de entrar con la cuenta de otro.
-- Reglas    : pedido del codirector técnico del 2026-12-23. RN-50 (cada acción
--             a nombre de quien la hizo). No cambia el rol principal ni la
--             separación de funciones de core.
-- Fecha     : 2026-12-23
-- ---------------------------------------------------------------------------
--
-- Es temporal: se saca con otra migración. Por email y sin RAISE, como las
-- altas anteriores: en una base reconstruida la cuenta puede no existir.

update core.usuarios
   set roles_adicionales = array_append(roles_adicionales, 'ADMINISTRACION'::core.rol_enum)
 where email = 'salta.agustin@gmail.com'
   and activo
   and not ('ADMINISTRACION'::core.rol_enum = any (roles_adicionales));
