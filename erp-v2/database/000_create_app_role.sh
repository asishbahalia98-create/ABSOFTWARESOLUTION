#!/bin/bash
set -e
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" -v app_password="$APP_DB_PASSWORD" -v db_name="$POSTGRES_DB" <<'EOSQL'
CREATE ROLE ab_erp_app LOGIN PASSWORD :'app_password';
GRANT CONNECT ON DATABASE :"db_name" TO ab_erp_app;
GRANT USAGE ON SCHEMA public TO ab_erp_app;
EOSQL
