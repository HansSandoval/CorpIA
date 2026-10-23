#!/bin/bash
# Carga en el servidor una base exportada con scripts/exportar-base.sh y la deja lista para producción.
#
#   cd /opt/corpia && bash ops/servidor/importar-base.sh /ruta/riego-migracion-XXXX.dump correo-admin@dominio.cl "Nombre Admin"
#
# Pasos (todo con respaldo previo, y la base NUEVA queda como datos normales: se editan y borran desde la app igual
# que cualquier otro):
#   1. Respaldo de lo que haya hoy en el servidor.
#   2. Detiene la API y la web (la base sigue arriba).
#   3. Restaura el archivo reemplazando el contenido de la base `riego` (pg_restore --clean).
#   4. Neutraliza las contraseñas y deja activo solo al administrador indicado (ops/servidor/neutralizar-usuarios.sql).
#   5. Vuelve a levantar todo y muestra el enlace de un solo uso para que el administrador elija su contraseña.
set -euo pipefail
cd "$(dirname "$0")/../.."

ARCHIVO="${1:?Uso: bash ops/servidor/importar-base.sh archivo.dump correo-admin \"Nombre\"}"
ADMIN="${2:?Falta el correo del administrador}"
NOMBRE="${3:-Administrador}"
PERFIL=(--profile https)
[ -f "$ARCHIVO" ] || { echo "No existe $ARCHIVO" >&2; exit 1; }
[ -f .env ] || { echo "Falta .env (ejecuta ops/servidor/crear-env.sh)." >&2; exit 1; }
docker compose "${PERFIL[@]}" exec -T db true 2>/dev/null || { echo "La base no está corriendo: despliega primero (scripts/desplegar.sh)." >&2; exit 1; }

echo "==> Verificando el archivo"
docker compose "${PERFIL[@]}" cp "$ARCHIVO" db:/tmp/migracion.dump
docker compose "${PERFIL[@]}" exec -T db pg_restore --file=/dev/null /tmp/migracion.dump || { echo "El archivo no se puede leer." >&2; exit 1; }

echo "==> Respaldo de lo que hay hoy"
docker compose "${PERFIL[@]}" exec -T respaldo respaldo.sh ahora

echo "==> Deteniendo API y web (la base sigue arriba)"
docker compose "${PERFIL[@]}" stop web api caddy >/dev/null 2>&1 || true

echo "==> Restaurando"
docker compose "${PERFIL[@]}" exec -T db sh -c 'pg_restore --clean --if-exists --no-owner --exit-on-error -U "$POSTGRES_USER" -d "$POSTGRES_DB" /tmp/migracion.dump && rm -f /tmp/migracion.dump'

echo "==> Neutralizando contraseñas viejas (solo queda activo $ADMIN)"
docker compose "${PERFIL[@]}" cp ops/servidor/neutralizar-usuarios.sql db:/tmp/neutralizar.sql
docker compose "${PERFIL[@]}" exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v admin_email="'"$ADMIN"'" -f /tmp/neutralizar.sql && rm -f /tmp/neutralizar.sql'

echo "==> Aplicando migraciones pendientes y levantando todo"
docker compose "${PERFIL[@]}" up -d
sleep 20

echo "==> Enlace para que el administrador elija su contraseña (un solo uso, vale 72 h)"
docker compose "${PERFIL[@]}" run --rm -T migrar npm run crear-admin -- --email "$ADMIN" --nombre "$NOMBRE" 2>&1 | grep -E "https?://|restablecer=" || echo "(no se pudo mostrar el enlace: ejecuta crear-admin a mano)"
echo
docker compose "${PERFIL[@]}" exec -T db sh -c 'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -Atc "select '"'"'registro_riego='"'"'||(select count(*) from registro_riego)||'"'"' icc_evento='"'"'||(select count(*) from icc_evento)||'"'"' usuarios_activos='"'"'||(select count(*) from usuarios where activo)"'
