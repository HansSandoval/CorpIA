#!/bin/bash
# Saca una copia completa de la base `riego` de ESTE computador (PostgreSQL nativo) para llevarla al servidor.
# Solo lee: no modifica nada. La clave se toma de backend/.env y no se imprime.
#
#   bash scripts/exportar-base.sh            → backups/riego-migracion-AAAAMMDD-HHMMSS.dump
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
export PATH="$PATH:/c/Program Files/PostgreSQL/17/bin"
command -v pg_dump >/dev/null || { echo "No encuentro pg_dump (PostgreSQL 17)." >&2; exit 1; }

eval "$(node -e '
  const fs = require("fs");
  const m = fs.readFileSync("backend/.env", "utf8").match(/^DATABASE_URL="?([^"\r\n]+)"?/m);
  if (!m) { console.error("Sin DATABASE_URL en backend/.env"); process.exit(1); }
  const u = new URL(m[1]);
  const q = (s) => "\x27" + String(s).replace(/\x27/g, "\x27\\\x27\x27") + "\x27";
  console.log(`export PGHOST=${q(u.hostname)} PGPORT=${q(u.port || 5432)} PGUSER=${q(decodeURIComponent(u.username))} PGPASSWORD=${q(decodeURIComponent(u.password))} PGDATABASE=${q(u.pathname.slice(1))}`);
')"

mkdir -p backups
SALIDA="backups/riego-migracion-$(date +%Y%m%d-%H%M%S).dump"
pg_dump --format=custom --compress=6 --no-owner --file="$SALIDA"
pg_restore --file=/dev/null "$SALIDA"   # lectura completa: un respaldo que no se puede leer no sirve
echo "OK $SALIDA ($(du -h "$SALIDA" | cut -f1))"
psql -Atc "select 'registro_riego='||(select count(*) from registro_riego)||' icc_evento='||(select count(*) from icc_evento)||' usuarios='||(select count(*) from usuarios)||' plan_semana='||(select count(*) from plan_semana)" | sed 's/^/contenido: /'
