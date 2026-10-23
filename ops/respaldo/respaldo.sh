#!/bin/sh
# Respaldo diario de la base de CorpIA: pg_dump comprimido, verificado, con retención por días.
#
#   respaldo.sh            queda corriendo: respalda todos los días a la hora indicada
#   respaldo.sh ahora      hace un respaldo ya y termina
#
# Variables: PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE (las de pg_dump), DESTINO (/respaldos),
# HORA_RESPALDO (HH:MM, 02:30), RETENCION_DIAS (30), RESPALDAR_AL_INICIAR (true).
# Escribe en POSIX sh (la imagen es Alpine/busybox).
set -eu

DESTINO="${DESTINO:-/respaldos}"
HORA="${HORA_RESPALDO:-02:30}"
RETENCION="${RETENCION_DIAS:-30}"
mkdir -p "$DESTINO"

# Tras reiniciar el servidor los contenedores arrancan en cualquier orden: se espera a que la base acepte conexiones
# (hasta 3 min) en vez de fallar el respaldo y quedar sin copia hasta el día siguiente.
esperar_base() {
  intentos=0
  until pg_isready -q -t 3; do
    intentos=$((intentos + 1))
    [ "$intentos" -ge 60 ] && { echo "[$(date '+%F %T')] la base no responde tras 3 minutos" >&2; return 1; }
    sleep 3
  done
}

respaldar() {
  esperar_base || return 1
  sello="$(date +%Y%m%d-%H%M%S)"
  tmp="$DESTINO/.riego-$sello.dump.parcial"
  final="$DESTINO/riego-$sello.dump"
  echo "[$(date '+%F %T')] respaldando ${PGDATABASE}@${PGHOST}…"
  if ! pg_dump --format=custom --compress=6 --no-owner --file="$tmp"; then
    echo "[$(date '+%F %T')] ERROR: pg_dump falló" >&2
    rm -f "$tmp"
    return 1
  fi
  # Un respaldo que no se puede leer no sirve: se comprueba antes de aceptarlo. Se lee el archivo completo
  # (con --list solo se vería el índice del comienzo y un archivo cortado pasaría).
  if ! pg_restore --file=/dev/null "$tmp" > /dev/null 2>&1; then
    echo "[$(date '+%F %T')] ERROR: el respaldo no pasó la verificación (lectura completa con pg_restore)" >&2
    rm -f "$tmp"
    return 1
  fi
  mv "$tmp" "$final"
  echo "[$(date '+%F %T')] OK $final ($(du -h "$final" | cut -f1))"
  # Retención: borra respaldos más viejos que N días, pero NUNCA el más reciente.
  find "$DESTINO" -name 'riego-*.dump' -type f -mtime "+$RETENCION" -print | while read -r viejo; do
    rm -f "$viejo" && echo "[$(date '+%F %T')] retención: borrado $viejo"
  done
}

if [ "${1:-}" = "ahora" ]; then
  respaldar
  exit $?
fi

[ "${RESPALDAR_AL_INICIAR:-true}" = "true" ] && { respaldar || true; }

ultimo_dia=""
echo "Respaldo diario a las $HORA (zona ${TZ:-UTC}); retención $RETENCION días."
while true; do
  hoy="$(date +%F)"
  if [ "$(date +%H:%M)" = "$HORA" ] && [ "$ultimo_dia" != "$hoy" ]; then
    respaldar || true
    ultimo_dia="$hoy"
  fi
  sleep 30
done
