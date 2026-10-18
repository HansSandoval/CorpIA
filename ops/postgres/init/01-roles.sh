#!/bin/sh
# Se ejecuta UNA vez, al crearse la base por primera vez (initdb de la imagen oficial de Postgres).
#
# Crea el usuario con el que trabaja la API (`corpia_app`): puede leer y escribir los datos, pero NO
# puede crear ni borrar tablas, ni cambiar la estructura, ni leer otras bases. Las migraciones las
# aplica el dueño (POSTGRES_USER) desde el servicio `migrar`. Así, aunque alguien lograra ejecutar
# SQL a través de la API, no podría destruir el esquema ni salir de esta base.
set -eu

: "${APP_DB_PASSWORD:?Falta APP_DB_PASSWORD en el .env}"

psql -v ON_ERROR_STOP=1 \
     --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
     -v app_pass="$APP_DB_PASSWORD" -v dueno="$POSTGRES_USER" <<'SQL'
SELECT current_database() AS bd \gset

-- Los roles son del servidor, no de la base: si ya existe (se recreó la base), se reutiliza y se le fija la clave.
SELECT format('CREATE ROLE corpia_app LOGIN PASSWORD %L', :'app_pass')
 WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'corpia_app') \gexec
ALTER ROLE corpia_app WITH LOGIN PASSWORD :'app_pass'
  NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS CONNECTION LIMIT 40;

-- Nadie más que quien se nombre aquí entra a esta base ni usa su esquema.
REVOKE ALL ON DATABASE :"bd" FROM PUBLIC;
GRANT CONNECT ON DATABASE :"bd" TO corpia_app;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO corpia_app;

-- Lo que el dueño cree después (cada migración) queda disponible para la API, solo para datos.
ALTER DEFAULT PRIVILEGES FOR ROLE :"dueno" IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO corpia_app;
ALTER DEFAULT PRIVILEGES FOR ROLE :"dueno" IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO corpia_app;

-- Una consulta o transacción que se cuelga no puede tener la base secuestrada para siempre.
ALTER ROLE corpia_app SET statement_timeout = '120s';                    -- la carga más pesada (ICC) tarda segundos
ALTER ROLE corpia_app SET lock_timeout = '30s';
ALTER ROLE corpia_app SET idle_in_transaction_session_timeout = '60s';
ALTER ROLE corpia_app SET search_path = public;
SQL

echo "01-roles: usuario corpia_app creado (solo datos, sin DDL)."
