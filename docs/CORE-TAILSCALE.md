# Integración con PostgreSQL del core por Tailscale

Para la versión que integra ambos backends con el esquema completo del Core,
consulta el [contrato compartido, el ensayo y el procedimiento de instalación](INTEGRACION-POSTGRESQL.md).

La API Go se conecta directamente a PostgreSQL del core. El navegador usa la API del portal. El equipo del core administra el esquema `public`, sus migraciones y sus datos. El portal administra `horas_sociales` mediante [sus migraciones Goose](../apps/api/db/migrations). La integración compartida queda pendiente de validación con su operador.

## Preparar la conexión

1. Confirma con el operador el nodo de Tailscale, el nombre MagicDNS o la IP privada, el puerto PostgreSQL, la base y la CA de TLS. Autoriza el tráfico desde el nodo del portal al puerto acordado en las reglas de Tailscale y en PostgreSQL. El puerto de base queda privado. Comprueba la resolución y la conexión **desde el entorno de red del contenedor de la API**. [MagicDNS](https://tailscale.com/docs/features/magicdns) · [Conectar un contenedor a Tailscale](https://tailscale.com/docs/features/containers/docker/how-to/connect-docker-container)
2. Solicita un rol no administrador para la API y otro para las migraciones del portal. Antes de aplicar Goose, confirma con el operador la propiedad de `horas_sociales` y del registro `public.goose_db_version` que usa el despliegue local. Las credenciales del core y del migrador se guardan en el gestor de secretos del operador.
3. Configura el servicio API con estas variables. Usa el origen HTTPS exacto desde donde se abre el portal y monta la clave JWT como archivo de solo lectura. La URL se inyecta como secreto de la API. En el ejemplo, el nombre debe coincidir con el certificado y la CA debe estar disponible dentro del contenedor. [Conexiones TLS de PostgreSQL](https://www.postgresql.org/docs/16/libpq-ssl.html)

   ```dotenv
   DATABASE_URL=postgresql://portal_app:CLAVE_CODIFICADA@core.nombre-tailnet.ts.net:5432/BASE?sslmode=verify-full&sslrootcert=/run/secrets/core-ca.crt&connect_timeout=5
   DB_MAX_CONNS=5
   CHECK_CORE_CATALOG=true
   APP_ORIGIN=https://ORIGEN_DEL_PORTAL
   JWT_KEY_FILE=/run/secrets/hs-jwt.key
   PROJECTS_WRITES_ENABLED=false
   ENROLLMENTS_WRITES_ENABLED=false
   CLOSURES_WRITES_ENABLED=false
   HOURS_WRITES_ENABLED=false
   ```

4. En el stack compartido ejecuta la API y el frontend con la conexión externa. `compose.core-local.yaml` arranca un PostgreSQL local para desarrollo y demo. Los flags del ejemplo controlan los cuatro módulos indicados. Limita por separado los permisos de escritura sobre `public.students` y `public.institutions` hasta que se autoricen sus mutaciones.
5. Verifica `/api/health/ready` y prueba con una sesión válida expedientes, instituciones, proyectos, el libro de horas, el mapa y los Excel. Readiness solo verifica la conexión y los catálogos académicos. El operador debe comprobar también las columnas y permisos de los demás módulos antes de publicar el portal.

## Cambios del core que debe revisar el operador

Los SQL de esta tabla reproducen adaptaciones en Docker local. El operador compara los cambios con su esquema actual, prueba la compatibilidad con el otro backend y aplica las migraciones que correspondan con el migrador del core. El portal mantiene la clasificación de proyectos, las cuentas, la autoría de acreditaciones y el historial de cierres en su propio esquema.

| Área | Contrato que necesita el portal | Referencia local |
| --- | --- | --- |
| Instituciones | `contacto_nombre`, `contacto_email`, `telefono` y `contacto_extension`. La extensión es texto y requiere teléfono. Confirmar que ambos servicios los limpien juntos. | [Contacto institucional](../deploy/core-local/contacto-institucional.sql) |
| Expedientes | `student_career_periods` y trigger de vigencias al crear o cambiar carrera. Acordar límites temporales, autor y motivo. Las fechas desconocidas del historial permanecen como tales. | [Vigencias académicas](../deploy/core-local/estudiantes-vigencias.sql) |
| Proyectos, asignaciones y cierres | `district_id` representa el municipio histórico de ejecución para el portal. Coordinar el estado `ABANDONADO`, el retiro `RETIRADA` y el bloqueo común de proyecto. El portal local permite exceder cupo tras confirmar. El core debe acordar su comportamiento antes de habilitar ambas escrituras. | [Proyectos](../deploy/core-local/proyectos-permisos.sql), [participaciones](../deploy/core-local/participaciones-permisos.sql) y [cierres](../deploy/core-local/cierres-permisos.sql) |
| Libro de horas | `hour_movements.origen`, `concepto` y `categoria_horas`. La categoría nueva admite `HABILIDADES_BLANDAS`, `TERRITORIO` y `PROFESIONALIZANTES`. Es obligatoria en las acreditaciones del portal y queda nula cuando el histórico carece del dato. Acordar idempotencia, bloqueo, permisos y autoría. | [Categoría de horas](../deploy/core-local/categoria-horas.sql) y [contrato local de horas](../deploy/core-local/horas-permisos.sql) |
| Dashboard y Excel | El portal usa `students.genero` existente y necesita permiso de lectura. Consulta la categoría de horas y las vigencias académicas. Se mantienen separados los datos históricos y las referencias vigentes. | [Migración base del core](../deploy/core-local/migrations/001_init_unified_schema.sql) |

En una copia autorizada, valida la conservación de referencias, movimientos y datos previos. Repite las pruebas con ambos backends. Habilita cada escritura compartida después de acordar el contrato y conceder únicamente los permisos necesarios para esa operación.

## Catálogo territorial

El core conserva la relación `geo_departments → geo_municipalities → geo_districts`. El portal presenta los 262 distritos como municipios históricos. Antes de cargar datos en el core compartido, el operador ejecuta el [inventario de solo lectura](../deploy/core-local/territory/inventory.sql) y verifica la cobertura esperada de 14 departamentos, 44 municipios actuales y 262 distritos. La [carga censal](../deploy/core-local/territory/load.sql) es transaccional, conserva los UUID existentes y aborta ante códigos, nombres o padres incompatibles. [Fuente censal del BCR/ONEC](https://censo2024.bcr.gob.sv/wp-content/uploads/tablas-geoportal/2025/1104/TAB_POB_AREA_1.pdf)

## Entornos locales

El [arranque local](../README.md#demostración-local) usa copias verificadas de [tres migraciones del core](../deploy/core-local/migrations) y los contratos anteriores. `--demo` agrega [datos ficticios](../deploy/core-local/demo/seed.sql) a `horas_sociales_demo`. El arranque reutiliza los datos y credenciales de su propio entorno. Las escrituras habilitadas en Docker local sirven para probar los flujos antes de coordinar su activación en la base compartida.
