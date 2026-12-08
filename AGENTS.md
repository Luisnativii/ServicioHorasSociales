# Instrucciones del repositorio

- Trabaja en la raíz. El código está en `apps/`. Consulta [CONTRIBUTING.md](CONTRIBUTING.md) y el issue antes de implementar cambios.
- Crea una rama `tipo/NUMERO-descripcion` desde `develop`. Las promociones de `develop` a `main` requieren una entrega autorizada.
- Compila, instala dependencias y ejecuta Go, Node y PostgreSQL dentro de Docker.
- Conserva `.env`, `.secrets/`, credenciales y volúmenes. No imprimas secretos ni registres datos personales.
- Conserva las migraciones ya aplicadas, los tags publicados y el historial compartido. Revisa el diff y valida dentro de Docker antes de integrar.
- Usa `scripts/version.sh` y los scripts Compose del repositorio para construir con la versión correcta.
