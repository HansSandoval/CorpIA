#!/bin/sh
# Respaldo diario de la base de CorpIA: pg_dump comprimido, verificado, con retención por días, copia cifrada fuera
# del servidor, prueba mensual de restauración y aviso por correo si algo de eso falla.
#
#   respaldo.sh              queda corriendo: respalda todos los días a la hora indicada
#   respaldo.sh ahora        hace un respaldo ya y termina
#   respaldo.sh fuera        sube el último respaldo al almacenamiento externo
#   respaldo.sh probar       restaura el último respaldo en una base temporal, la compara y la borra
#   respaldo.sh probar-aviso manda un correo de prueba a AVISAR_A
#
# Variables: PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE (las de pg_dump), DESTINO (/respaldos),
# HORA_RESPALDO (HH:MM, 02:30), RETENCION_DIAS (30), RESPALDAR_AL_INICIAR (true), DIA_PRUEBA (01),
# AVISAR_A y SMTP_* (avisos), CLAVE_PUBLICA y S3_* (copia externa; sin ellas no se hace).
# Escribe en POSIX sh (la imagen es Alpine/busybox).
set -eu

DESTINO="${DESTINO:-/respaldos}"
HORA="${HORA_RESPALDO:-02:30}"
RETENCION="${RETENCION_DIAS:-30}"
DIA_PRUEBA="${DIA_PRUEBA:-01}"
BASE_PRUEBA="corpia_prueba_restauracion"
mkdir -p "$DESTINO"

log() { echo "[$(date '+%F %T')] $*"; }
error() { log "ERROR: $*" >&2; }
ultimo() { find "$DESTINO" -name 'riego-*.dump' -type f | sort | tail -1; }

# Tras reiniciar el servidor los contenedores arrancan en cualquier orden: se espera a que la base acepte conexiones
# (hasta 3 min) en vez de fallar el respaldo y quedar sin copia hasta el día siguiente.
esperar_base() {
  intentos=0
  until pg_isready -q -t 3; do
    intentos=$((intentos + 1))
    [ "$intentos" -ge 60 ] && { error "la base no responde tras 3 minutos"; return 1; }
    sleep 3
  done
}

respaldar() {
  esperar_base || return 1
  sello="$(date +%Y%m%d-%H%M%S)"
  tmp="$DESTINO/.riego-$sello.dump.parcial"
  final="$DESTINO/riego-$sello.dump"
  log "respaldando ${PGDATABASE}@${PGHOST}…"
  if ! pg_dump --format=custom --compress=6 --no-owner --file="$tmp"; then
    error "pg_dump falló"
    rm -f "$tmp"
    return 1
  fi
  # Un respaldo que no se puede leer no sirve: se comprueba antes de aceptarlo. Se lee el archivo completo
  # (con --list solo se vería el índice del comienzo y un archivo cortado pasaría).
  if ! pg_restore --file=/dev/null "$tmp" > /dev/null 2>&1; then
    error "el respaldo no pasó la verificación (lectura completa con pg_restore)"
    rm -f "$tmp"
    return 1
  fi
  mv "$tmp" "$final" || { error "no se pudo dejar el respaldo en $DESTINO"; return 1; }
  log "OK $final ($(du -h "$final" | cut -f1))"
  # Retención: borra respaldos más viejos que N días, pero NUNCA el más reciente.
  find "$DESTINO" -name 'riego-*.dump' -type f -mtime "+$RETENCION" -print | while read -r viejo; do
    rm -f "$viejo" && log "retención: borrado $viejo"
  done
}

externo_configurado() { [ -n "${CLAVE_PUBLICA:-}" ] && [ -n "${S3_BUCKET:-}" ] && [ -n "${S3_LLAVE:-}" ] && [ -n "${S3_SECRETO:-}" ]; }

# Sube el último respaldo cifrado con `age`: el servidor solo tiene la clave PÚBLICA, así que ni quien entre al
# servidor ni quien entre al almacenamiento puede leerlo. No borra nada allá: la retención se define en el bucket.
subir_fuera() {
  externo_configurado || { log "copia externa sin configurar: el respaldo queda solo en este servidor"; return 0; }
  archivo="$(ultimo)"
  [ -n "$archivo" ] || { error "no hay respaldos que subir"; return 1; }
  nombre="$(basename "$archivo").age"
  cifrado="/tmp/$nombre"
  if ! age -r "$CLAVE_PUBLICA" -o "$cifrado" "$archivo"; then
    error "no se pudo cifrar $archivo"
    rm -f "$cifrado"
    return 1
  fi
  if RCLONE_CONFIG=/tmp/rclone.conf RCLONE_CONFIG_FUERA_TYPE=s3 RCLONE_CONFIG_FUERA_PROVIDER=Other \
     RCLONE_CONFIG_FUERA_ENDPOINT="${S3_ENDPOINT:-}" RCLONE_CONFIG_FUERA_REGION="${S3_REGION:-}" \
     RCLONE_CONFIG_FUERA_ACCESS_KEY_ID="$S3_LLAVE" RCLONE_CONFIG_FUERA_SECRET_ACCESS_KEY="$S3_SECRETO" \
     rclone copyto --s3-no-check-bucket --retries 3 --timeout 60s "$cifrado" "fuera:$S3_BUCKET/$nombre"; then
    rm -f "$cifrado"
    log "OK copia externa $nombre"
  else
    rm -f "$cifrado"
    error "no se pudo subir la copia externa $nombre"
    return 1
  fi
}

# Filas por tabla, «tabla=n», para comparar la base real con la restaurada.
contar() {
  filas="$(psql -d "$1" -At -v ON_ERROR_STOP=1 -c "
    SELECT table_name || '=' || (xpath('/row/c/text()', query_to_xml(format('SELECT count(*) AS c FROM public.%I', table_name), false, true, '')))[1]::text
      FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1")" || return 1
  printf '%s\n' "$filas" | tr -d '\r'
}

# Restaura el último respaldo en una base temporal (nunca sobre la que está en uso) y comprueba que estén todas las
# tablas y que ninguna haya quedado vacía teniendo datos en la base real.
probar() {
  archivo="$(ultimo)"
  [ -n "$archivo" ] || { error "no hay respaldos que probar"; return 1; }
  esperar_base || return 1
  dropdb --if-exists "$BASE_PRUEBA" 2>/dev/null || true
  if ! restaurar.sh "$archivo" "$BASE_PRUEBA"; then
    error "el respaldo $archivo NO se puede restaurar"
    return 1
  fi
  real="$(contar "$PGDATABASE")" && copia="$(contar "$BASE_PRUEBA")" || { error "no se pudieron contar las tablas"; dropdb --if-exists "$BASE_PRUEBA"; return 1; }
  dropdb --if-exists "$BASE_PRUEBA" || error "no se pudo borrar la base temporal $BASE_PRUEBA"
  malas=""
  for fila in $real; do
    tabla="${fila%%=*}"; n="${fila#*=}"
    m="$(printf '%s\n' "$copia" | sed -n "s/^$tabla=//p")"
    if [ -z "$m" ]; then malas="$malas $tabla(falta)"
    elif [ "$n" -gt 0 ] && [ "$m" -eq 0 ]; then malas="$malas $tabla(vacía)"; fi
  done
  [ -z "$malas" ] || { error "la restauración de prueba quedó incompleta:$malas"; return 1; }
  log "OK restauración de prueba de $archivo: $(printf '%s\n' "$copia" | wc -l | tr -d ' ') tablas completas"
}

# Aviso por correo. Las credenciales van por la entrada estándar de curl, no en la línea de comandos.
avisar() {
  [ -n "${SMTP_HOST:-}" ] && [ -n "${AVISAR_A:-}" ] || { error "sin correo configurado para avisar: $1"; return 1; }
  de="$(printf '%s' "${SMTP_FROM:-${SMTP_USER:-}}" | sed 's/.*<\([^>]*\)>.*/\1/; s/"//g')"
  esquema=smtp; [ "${SMTP_SECURE:-false}" = "true" ] && esquema=smtps
  esc() { printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g'; }
  mensaje="$(mktemp)"
  printf 'From: CorpIA <%s>\r\nTo: %s\r\nSubject: =?UTF-8?B?%s?=\r\nDate: %s\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n%s\r\n\r\nServidor: %s\r\n' \
    "$de" "$AVISAR_A" "$(printf 'CorpIA: %s' "$1" | base64 | tr -d '\r\n')" "$(date -R)" "$2" "${APP_URL:-}" > "$mensaje"
  seguridad=--ssl-reqd; [ "${SMTP_SIN_TLS:-}" = "si" ] && seguridad=--ssl
  if { printf 'url = "%s://%s:%s"\n' "$esquema" "$SMTP_HOST" "${SMTP_PORT:-587}"
       [ -z "${SMTP_USER:-}" ] || printf 'user = "%s:%s"\n' "$(esc "$SMTP_USER")" "$(esc "${SMTP_PASS:-}")"
     } | curl -sS -K - "$seguridad" --max-time 60 --mail-from "$de" --mail-rcpt "$AVISAR_A" -T "$mensaje"; then
    rm -f "$mensaje"; log "aviso enviado"
  else
    rm -f "$mensaje"; error "no se pudo enviar el aviso «$1»"; return 1
  fi
}

# Lo de todos los días. Cada parte que falla avisa, y no impide las demás.
diario() {
  if respaldar; then
    subir_fuera || avisar "falló la copia externa del respaldo" "El respaldo de hoy quedó en el servidor, pero no se pudo subir la copia externa. Detalle: docker compose logs respaldo" || true
    if [ "$(date +%d)" = "$DIA_PRUEBA" ]; then
      probar || avisar "el respaldo no pasó la prueba de restauración" "El respaldo mensual de prueba no se pudo restaurar completo. Detalle: docker compose logs respaldo" || true
    fi
  else
    avisar "FALLÓ el respaldo de la base" "Hoy no se pudo respaldar la base. El último respaldo bueno es: $(ultimo). Detalle: docker compose logs respaldo" || true
  fi
}

case "${1:-}" in
  "") ;;
  ahora) respaldar; exit $? ;;
  fuera) subir_fuera; exit $? ;;
  probar) probar; exit $? ;;
  probar-aviso) avisar "prueba de aviso" "Si lees esto, los avisos del respaldo funcionan."; exit $? ;;
  *) echo "Uso: respaldo.sh [ahora|fuera|probar|probar-aviso]" >&2; exit 2 ;;
esac

[ "${RESPALDAR_AL_INICIAR:-true}" = "true" ] && { respaldar || true; }

ultimo_dia=""
echo "Respaldo diario a las $HORA (zona ${TZ:-UTC}); retención $RETENCION días; prueba de restauración el día $DIA_PRUEBA."
externo_configurado && echo "Copia externa cifrada: $S3_BUCKET" || echo "Copia externa SIN CONFIGURAR: los respaldos están solo en este servidor."
while true; do
  hoy="$(date +%F)"
  if [ "$(date +%H:%M)" = "$HORA" ] && [ "$ultimo_dia" != "$hoy" ]; then
    diario || true
    ultimo_dia="$hoy"
  fi
  sleep 30
done
