# Cuentas administradoras

La ruta `/administradores` y la API `/api/v1/admin/cuentas` requieren una cuenta activa con rol `SOPORTE`. Soporte puede activar, desactivar y restablecer la contraseña de cuentas `ADMIN`. La cuenta única de Soporte está protegida. Los cambios de estado y de contraseña invalidan las sesiones anteriores de la cuenta afectada.

La migración asigna `ADMIN` a las cuentas existentes. El comando administrativo crea cuentas `ADMIN`; la asignación inicial de `SOPORTE` se realiza con el propietario de la base. Al promover una cuenta se debe incrementar `version_sesion` para que inicie sesión de nuevo antes de administrar el portal.
