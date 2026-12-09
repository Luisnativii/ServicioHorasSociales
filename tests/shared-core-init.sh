#!/bin/sh
# PostgreSQL efímero. Usar los archivos del Core al lado de Servicio.
(
    set -eu
    cd /opt/core-migrations
    test -f 019_contrato_servicio_horas.sql
    for migration in [0-9][0-9][0-9]_*.sql; do
        psql -X -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 --single-transaction +            -v "name=$migration" -v "checksum=$(sha256sum "$migration" | cut -d ' ' -f 1)" +            -f "$migration" -f - <<'SQL'
INSERT INTO public.schema_migrations (name, checksum) VALUES (:'name', :'checksum')
ON CONFLICT (name) DO UPDATE SET checksum = EXCLUDED.checksum;
SQL
    done
)
