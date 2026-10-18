#!/bin/sh
# Restaura un respaldo en una base NUEVA (nunca sobre la que está en uso).
#
#   restaurar.sh /respaldos/riego-20261012-020000.dump riego_restaurada
#
# Después se revisa la base nueva y, si está bien, se apunta la API a ella (o se renombra). Variables
# de conexión: las de siempre (PGHOST PGUSER PGPASSWORD). Necesita un usuario que pueda crear bases.
set -eu

archivo="${1:?Uso: restaurar.sh <archivo.dump> <base_nueva>}"
base="${2:?Uso: restaurar.sh <archivo.dump> <base_nueva>}"

case "$base" in
  *[!a-zA-Z0-9_]*) echo "El nombre de la base solo puede llevar letras, números y _" >&2; exit 2 ;;
esac
[ -f "$archivo" ] || { echo "No existe $archivo" >&2; exit 2; }
pg_restore --file=/dev/null "$archivo" > /dev/null 2>&1 || { echo "El respaldo no se puede leer: $archivo" >&2; exit 3; }

if psql -d postgres -tAc "SELECT 1 FROM pg_database WHERE datname = '$base'" | grep -q 1; then
  echo "La base $base ya existe: elige otro nombre (no se pisa nada)." >&2
  exit 4
fi

createdb "$base"
if ! pg_restore --no-owner --exit-on-error --dbname="$base" "$archivo"; then
  echo "La restauración falló: se elimina la base $base a medio crear." >&2
  dropdb --if-exists "$base"
  exit 5
fi
echo "Listo: restaurado en la base $base."
psql -d "$base" -tAc "SELECT 'bloques=' || (SELECT count(*) FROM bloques) || ' registro_riego=' || (SELECT count(*) FROM registro_riego) || ' usuarios=' || (SELECT count(*) FROM usuarios)"
