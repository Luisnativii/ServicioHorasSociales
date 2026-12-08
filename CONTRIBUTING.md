# Contribuir al Portal de Horas Sociales

`develop` integra el trabajo de los issues y `main` contiene las entregas aprobadas. El código vive en la raíz, principalmente en `apps/api` y `apps/web`.

1. Abre un issue y define criterios de aceptación. Usa una etiqueta `type:` y registra su estado.
2. Actualiza `develop` y crea manualmente su rama `tipo/NUMERO-descripcion`.
3. Ejecuta y registra las comprobaciones pertinentes dentro de Docker. Para cambios amplios usa `bash scripts/ci.sh`.
4. Abre un PR hacia `develop`. Usa un título convencional terminado en `(#NUMERO)`, agrega una línea `Closes #NUMERO` y selecciona una sola etiqueta `version:patch`, `version:minor` o `version:major`.
5. Integra por squash cuando se apruebe. Cambia el estado del issue a `status:done`.
6. Promueve el estado validado de `develop` a `main` mediante un PR de entrega autorizado.

GitHub Actions está desactivado. `scripts/check-gitflow.sh` comprueba las reglas de PR de issues y SemVer sin publicar cambios. Los tags existentes `VMAJOR.MINOR.PATCH` son la referencia para construir con `scripts/version.sh`. El merge por sí solo no publica imágenes, crea tags ni despliega servicios.

Mantén fuera de Git los secretos, credenciales, datos personales, capturas y compilados. Conserva los volúmenes y los archivos de conexión. Revisa el diff antes de cada commit.
