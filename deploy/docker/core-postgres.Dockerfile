FROM postgres:16-alpine

COPY deploy/core-local/migrations/ /opt/core-migrations/
COPY --chmod=0644 deploy/core-local/init-db.sh /docker-entrypoint-initdb.d/10-core.sh
