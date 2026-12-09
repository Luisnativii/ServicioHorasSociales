#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
docker version --format '{{.Server.Version}}' >/dev/null
[ ! -L .secrets ] || { echo '.secrets debe ser un directorio regular.' >&2; exit 1; }
umask 077
mkdir -p .secrets
project=hs-core-local
database=horas_sociales
bootstrap=core-local
compose_args=()
if [ "${1:-}" = --demo ]; then
  project=hs-core-demo
  database=horas_sociales_demo
  bootstrap=core-demo
  compose_args=(--demo)
  shift
fi
[ "$#" = 0 ] || { echo 'Uso: bash scripts/start-core-local.sh [--demo]' >&2; exit 1; }
config=".secrets/$project.env"
if [ ! -e "$config" ] && [ ! -L "$config" ]; then
  password=$(docker run --rm node:22.23.4-bookworm-slim \
    node -p 'require("node:crypto").randomBytes(32).toString("hex")')
  [[ "$password" =~ ^[a-f0-9]{64}$ ]]
  (set -C; printf 'POSTGRES_USER=%s\nPOSTGRES_DB=%s\nPOSTGRES_PASSWORD=%s\n' "${project//-/_}" "$database" "$password" > "$config")
  unset password
fi

dc() { bash scripts/dc-core-local.sh ${compose_args[@]+"${compose_args[@]}"} "$@"; }
db_sql() {
  dc exec -T db sh -c 'exec psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB" "$@"' sh "$@"
}
dc config --quiet
dc up -d --build --wait --wait-timeout 180 db
if [ "$bootstrap" = core-demo ] && [ "$(db_sql -Atc 'SELECT current_database()')" != "$database" ]; then
  echo 'La demostración requiere la base horas_sociales_demo.' >&2
  exit 1
fi
dc run --rm --no-deps -T jwt-init
bash scripts/migrate.sh "$bootstrap"

# Los catálogos del core son de solo lectura. Los permisos institucionales se conceden por columna.
dc exec -T db sh -c 'exec psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' <<'SQL'
GRANT USAGE ON SCHEMA public TO hs_app;
GRANT SELECT ON TABLE public.faculties, public.careers,
    public.geo_departments, public.geo_municipalities, public.geo_districts TO hs_app;
SQL

dc exec -T db sh -c 'exec psql -X -v ON_ERROR_STOP=1 -v app_role=hs_app -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
  < deploy/core-local/contacto-institucional.sql

dc exec -T db sh -c 'exec psql -X -v ON_ERROR_STOP=1 -v app_role=hs_app -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
  < deploy/core-local/estudiantes-vigencias.sql

dc exec -T db sh -c 'exec psql -X -v ON_ERROR_STOP=1 -v app_role=hs_app -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
  < deploy/core-local/proyectos-permisos.sql

dc exec -T db sh -c 'exec psql -X -v ON_ERROR_STOP=1 -v app_role=hs_app -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
  < deploy/core-local/participaciones-permisos.sql

dc exec -T db sh -c 'exec psql -X -v ON_ERROR_STOP=1 -v app_role=hs_app -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
  < deploy/core-local/cierres-permisos.sql

db_sql < deploy/core-local/categoria-horas.sql

dc exec -T db sh -c 'exec psql -X -v ON_ERROR_STOP=1 -v app_role=hs_app -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
  < deploy/core-local/horas-permisos.sql
dc exec -T db sh -c 'exec psql -X -v ON_ERROR_STOP=1 -v app_role=hs_app -U "$POSTGRES_USER" -d "$POSTGRES_DB"' \
  < deploy/core-local/revocar-horas.sql

if [ "$bootstrap" = core-demo ]; then
  if [ "$(db_sql -Atc 'SELECT EXISTS (SELECT FROM horas_sociales.administrador WHERE activo)')" != t ]; then
    if [ ! -t 0 ] || [ "$(db_sql -Atc 'SELECT EXISTS (SELECT FROM horas_sociales.administrador)')" = t ]; then
      echo 'Crea una cuenta ADMIN de prueba con scripts/dc-core-local.sh --demo y vuelve a arrancar.' >&2
      exit 1
    fi
    dc build admin
    dc run --rm --no-deps admin create --email admin@portal.test
  fi
  if [ "$(db_sql -Atc "SELECT EXISTS (SELECT FROM public.projects WHERE atributos->>'fuente'='demostracion-local-v1')")" != t ]; then
    db_sql < deploy/core-local/territory/load.sql
    db_sql < deploy/core-local/demo/seed.sql
  fi
fi

dc up -d --build --wait --wait-timeout 180 db api web
printf 'Portal local: http://127.0.0.1:%s/\n' "${HS_CORE_LOCAL_PORT:-18081}"
