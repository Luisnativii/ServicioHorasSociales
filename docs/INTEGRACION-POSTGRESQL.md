# Integración de Servicio y Core en PostgreSQL

En la laptop corren dos frontends, dos backends y un PostgreSQL. Core administra
`public` con su migrador Node. Servicio administra `horas_sociales` con Goose.
Los dos backends escriben con sus propias reglas de negocio y comparten las
identidades, los estados terminales y el libro de horas.

El trabajo se prepara en `chore/94-integracion-postgresql-compartido` en Servicio
y en el fork propio del backend Core. El repositorio original es la referencia
para sincronizar cambios del equipo del Core. [Rama del Core](https://github.com/Luisnativii/Core-horas-sociales/tree/chore/94-integracion-postgresql-compartido) · [Issue de despliegue](https://github.com/Luisnativii/ServicioHorasSociales/issues/94)

El [parche del frontend del Core](../deploy/shared-core/core-frontend.patch)
está preparado sobre `7bb0366` del repositorio público de su equipo. El editor
envía la revisión del proyecto y el libro identifica las horas de Servicio y
oculta su botón de revocación. Desde el checkout del frontend, comprobar el
parche con `git apply --check <ruta-al-parche>` y aplicarlo con
`git apply <ruta-al-parche>`. [Frontend del Core](https://github.com/jaalgori0/Proyecto-de-horas-sociales-frontend/tree/7bb0366)

| Operación | Contrato compartido |
| --- | --- |
| Expedientes | PostgreSQL registra las vigencias al crear o cambiar carrera desde ambos backends. Para expedientes anteriores, el primer cambio registra el fin de la carrera anterior con inicio desconocido. |
| Contacto | `contacto_extension` es opcional. PostgreSQL limpia la extensión cuando se elimina el teléfono. El Core también la limpia cuando reemplaza un teléfono desde su API. Servicio puede enviar teléfono y extensión al mismo tiempo. |
| Proyectos | El trigger del Core asigna la clasificación inicial. Servicio llama a la función del Core para cambiar la naturaleza cuando existen sus clasificaciones. Tipo, área, modalidad y responsable siguen en el esquema de Servicio. Su formulario envía la revisión de apertura y ambos backends pueden rechazar una edición obsoleta si reciben esa revisión. |
| Cierres | `ABANDONADO` es terminal, como `FINALIZADO` y `CANCELADO`. El Core lo presenta como «Cerrado». Sus reaperturas automáticas existentes siguen reservadas para el flujo de `FINALIZADO`. |
| Cupos | El Core conserva el límite estricto y Servicio conserva el sobrecupo confirmado. El Core cuenta las plazas después de adquirir el candado y, al acreditar, toma el proyecto antes del estudiante. |
| Horas | La categoría y la procedencia son columnas opcionales. Las altas manuales nuevas se marcan `CORE` o `SERVICIO`. El Core rechaza revocar movimientos de Servicio y mantiene su política para las horas manuales antiguas sin marca. Servicio revoca sus acreditaciones en proyectos y participaciones abiertas con motivo y autor, y reserva la solicitud original para evitar reacreditar por reintento. |
| Métricas | Servicio conserva la meta de 300 internas y 300 externas. El Core conserva sus 600 acumuladas. Ambos leen los mismos movimientos. |

## Ensayo local

Colocar el checkout del fork en la carpeta hermana `horas-sociales-core-backend`
y revisar ambos diffs. Para un checkout nuevo, indicar ese nombre al clonar
el fork `Luisnativii/Core-horas-sociales`. Ejecutar desde Servicio, con Docker activo:

```bash
bash scripts/check-core-readiness.sh
bash scripts/check-core-readiness.sh --shared --e2e
```

El primero comprueba la base de desarrollo histórica. El segundo usa un
proyecto Compose independiente y PostgreSQL efímero, carga las migraciones
versionadas del Core, aplica los permisos de Servicio y ejecuta las pruebas
de HTTP de ambos backends y el recorrido Chromium de Servicio. Usa datos sintéticos. El
inventario y la carga del catálogo territorial siguen en
[`deploy/core-local/territory`](../deploy/core-local/territory).

## Instalación en la laptop

1. Registrar las versiones instaladas de ambos repositorios, motor PostgreSQL,
   red Docker y origen HTTPS. Ejecutar [el inventario de solo lectura](../deploy/shared-core/preflight.sql)
   como operador. Si hay columnas o triggers equivalentes creados manualmente
   sin registro de migración, conciliar su definición antes de ejecutar `019`.
2. Sacar un respaldo autorizado y ensayar su restauración. Comparar conteos y
   hacer una prueba de lectura del Core. Confirmar si ya existen acreditaciones
   de Servicio. Si las hay, identificar su procedencia con la tabla
   `horas_sociales.autor_movimiento` antes de admitir revocaciones sobre el
   histórico. Las instalaciones nuevas conservan `NULL` en los movimientos
   antiguos del Core.
3. Aplicar `019_contrato_servicio_horas.sql` con el migrador del Core, junto
   con la versión compatible de su backend y el parche de su frontend. La migración usa un límite de
   espera para los bloqueos de DDL. Si falla, comparar el estado con el
   inventario y reintentar cuando se libere el bloqueo.
4. Para una instalación vacía, ejecutar Goose `up-to 1` con la cuenta de
   arranque, para crear `horas_sociales` y `public.goose_db_version`.
   Revisar los roles existentes y usar
   [el aprovisionamiento de roles del Portal](../scripts/provision-db-roles.sql)
   para `hs_app` y `hs_migrator`, inyectando sus claves sin registrarlas.
   Ejecutar las migraciones pendientes con `hs_migrator`. Revisar
   la propiedad y los grants existentes antes de ejecutar
   [los permisos de operación sobre el Core](../deploy/shared-core/grants.sql),
   pasando `-v app_role=hs_app` a `psql`. Usar un rol dedicado con
   acceso por columna, según el script. Los roles de la demo son exclusivos de
   su entorno.
5. Configurar [Compose de Servicio](../deploy/shared-core/compose.yaml) con las
   imágenes por digest, la red del Core, URLs inyectadas y el archivo JWT.
   Configurar el origen privado HTTPS hacia el puerto loopback de Servicio.
   Comprobar rutas privadas, readiness y pantallas con la cuenta de aplicación.
6. Habilitar las escrituras tras verificar, en ambos aplicativos, creación y
   lectura cruzada de proyectos, alta/cambio de carrera, contacto sin teléfono,
   cupo y excepciones, cierre/abandono, alta de horas, repetición de solicitudes,
   revocación autorizada, importación CSS, mapa, reportes, Excel y reinicio.
   Usar registros de prueba autorizados. Guardar resultados agregados y los
   identificadores de imágenes, sin credenciales ni expedientes en los logs.

## Recuperación

Ante un fallo de Servicio, detener su stack para cortar escrituras, conservar
su esquema y verificar que el Core sigue leyendo y escribiendo. Restaurar la
imagen compatible anterior de Servicio o revocar los permisos nuevos según
la causa. Mantener los datos y las migraciones ya aplicadas. Si ya existen
proyectos `ABANDONADO` o acreditaciones de Servicio, mantener un backend del
Core que comprenda esos datos. Tomar una decisión de restauración con el
operador si el incidente requiere rebobinar información compartida.

## Alcance pendiente de aceptación

La validación final exige confirmar la revisión del frontend que está
instalada en la laptop y el inventario de su base. Las ediciones obsoletas
de instituciones y estudiantes siguen pendientes. El ensayo
sintético comprueba el SQL de conciliación que actualiza horas CSS y conserva
las horas manuales. La regresión completa del Core necesita PDF y Excel
autorizados que cubran expedientes con acreditaciones y cierres de Servicio.

## Evidencia de ensayo

- PostgreSQL 16 aislado con el esquema completo del Core y con la base local
  histórica. Las pruebas de Servicio cubrieron sus permisos, el alta y la
  edición de proyectos, la revocación con reintento, el cierre y los reportes.
- Goose aplicó hasta `00009` en el PostgreSQL 18 de pruebas de Servicio,
  con cuentas de ejecución y migración separadas.
- El backend del Core pasó el ensayo HTTP de contacto, revisión, cupos,
  cierre y horas. El paso SQL de conciliación CSS actualizó el movimiento
  importado y conservó el manual en un lote sintético.
- El frontend del Core sobre `7bb0366` compiló con el parche y Chromium
  comprobó que el expediente conserva la opción de revocar para horas del
  Core y la oculta para horas de Servicio.
- El ensayo `--shared --e2e` pasó el recorrido Chromium de Servicio con dos
  administradores, CSRF, instituciones, proyectos, expedientes, asignación,
  acreditación, revocación, retiro, cierre, reportes, Excel y cierre de sesión.
