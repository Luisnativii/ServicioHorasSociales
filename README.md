# Portal de Horas Sociales

Portal administrativo para consultar expedientes, gestionar instituciones y proyectos, acreditar horas y exportar reportes en Excel. La API Go y el frontend React se ejecutan en Docker. El portal usa PostgreSQL y comparte el esquema de negocio con el core.

## Demostración local

En la raíz del repositorio, con Docker Compose y Bash:

```sh
bash scripts/start-core-local.sh --demo
```

Abre [el portal de demostración](http://127.0.0.1:18081). En una instalación nueva el arranque pide una contraseña para `admin@portal.test`. En los siguientes arranques reutiliza el volumen y las cuentas. La demo carga expedientes y proyectos ficticios y un catálogo territorial de referencia. Una demo nueva incluye ejemplos ficticios de categorías de horas y género registrado. Busca el carnet `98500019` para revisar un expediente sin horas o abre **Reportes** para consultar la actividad de muestra.

Para levantar el core local con los catálogos base y sin expedientes de muestra, ejecuta `bash scripts/start-core-local.sh`. Ambos entornos usan el mismo puerto por defecto. Para operar la demo:

```sh
bash scripts/dc-core-local.sh --demo ps
bash scripts/dc-core-local.sh --demo logs --tail 80 api web
bash scripts/dc-core-local.sh --demo stop
```

## Integración y mantenimiento

- [Conectar PostgreSQL del core por Tailscale y conciliar cambios de esquema](docs/CORE-TAILSCALE.md).
- [Contrato HTTP de la API](api/README.md) y [especificación OpenAPI](api/openapi.yaml).
- [Contribuir, validar y promover cambios a main](CONTRIBUTING.md).
- [Pruebas aisladas](tests/README.md). Desde la raíz, `bash scripts/ci.sh` ejecuta la secuencia completa en Docker.
