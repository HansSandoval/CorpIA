#!/bin/bash
# Crea el archivo .env de PRODUCCIÓN en el servidor, con claves aleatorias generadas ahí mismo. Los secretos
# (claves de la base, JWT y la contraseña de aplicación de Gmail) nunca pasan por el chat ni por el repositorio.
#
#   cd /opt/corpia && bash ops/servidor/crear-env.sh
#
# Pregunta: dirección web (dominio, o la IP del servidor para usar un nombre provisional sslip.io), correo del
# administrador y los datos de Gmail (usuario + contraseña de aplicación). Se puede automatizar con las variables
# DOMINIO, IP_SERVIDOR, ADMIN_EMAIL, ADMIN_NOMBRE, GMAIL_USER, GMAIL_APP_PASS. No sobrescribe un .env existente
# (FORZAR=1 para hacerlo; se guarda copia).
set -euo pipefail
cd "$(dirname "$0")/../.."
[ -f .env.example ] || { echo "No encuentro .env.example (¿estás en /opt/corpia?)." >&2; exit 1; }

if [ -f .env ] && [ "${FORZAR:-0}" != "1" ]; then
  echo "Ya existe .env. No se toca (usa FORZAR=1 para recrearlo; se guarda copia .env.bak)." >&2
  exit 1
fi
[ -f .env ] && cp -p .env .env.bak

pedir() { # pedir VARIABLE "pregunta" [secreto]
  local var="$1" msg="$2" sec="${3:-}" val="${!1:-}"
  if [ -z "$val" ]; then
    if [ -n "$sec" ]; then read -r -s -p "$msg: " val || true; echo; else read -r -p "$msg: " val || true; fi
  fi
  printf -v "$var" '%s' "$val"
}

echo "Dirección web: escribe tu dominio (p. ej. riego.corporaglobal.cl) o deja vacío para usar un nombre provisional con la IP."
pedir DOMINIO "Dominio (vacío = provisional)"
if [ -z "$DOMINIO" ]; then
  pedir IP_SERVIDOR "IP pública del servidor (p. ej. 203.0.113.10)"
  [[ "$IP_SERVIDOR" =~ ^[0-9]{1,3}(\.[0-9]{1,3}){3}$ ]] || { echo "IP no válida." >&2; exit 1; }
  DOMINIO="${IP_SERVIDOR//./-}.sslip.io"
  echo "  → se usará $DOMINIO (nombre provisional que apunta a esa IP; Caddy le saca el certificado HTTPS solo)."
fi
[[ "$DOMINIO" =~ ^[a-zA-Z0-9]([a-zA-Z0-9.-]*[a-zA-Z0-9])?$ ]] || { echo "Dominio no válido." >&2; exit 1; }

pedir ADMIN_EMAIL "Correo del administrador (el que entra primero)"
[[ "$ADMIN_EMAIL" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]] || { echo "Correo no válido." >&2; exit 1; }
pedir ADMIN_NOMBRE "Nombre del administrador"
echo "Correo saliente (Gmail con contraseña de aplicación; vacío = sin correo, el enlace se muestra en pantalla):"
pedir GMAIL_USER "Cuenta Gmail que enviará los correos"
GMAIL_APP_PASS=""
if [ -n "$GMAIL_USER" ]; then pedir GMAIL_APP_PASS "Contraseña de aplicación de 16 letras (no se muestra)" secreto; GMAIL_APP_PASS="${GMAIL_APP_PASS// /}"; fi

gen() { head -c "$1" /dev/urandom | base64 | tr '+/' '-_' | tr -d '=\n'; }
declare -A V=(
  [POSTGRES_PASSWORD]="$(gen 24)"
  [APP_DB_PASSWORD]="$(gen 24)"
  [JWT_SECRET]="$(gen 48)"
  [APP_URL]="https://$DOMINIO"
  [DOMINIO]="$DOMINIO"
  [COOKIE_SECURE]="true"
  [WEB_BIND]="127.0.0.1"
  [TRUST_PROXY]="2"
  [ADMIN_INICIAL_EMAIL]="$ADMIN_EMAIL"
  [ADMIN_INICIAL_NOMBRE]="$ADMIN_NOMBRE"
)
if [ -n "$GMAIL_USER" ]; then
  V[SMTP_HOST]="smtp.gmail.com"; V[SMTP_PORT]="587"; V[SMTP_SECURE]="false"
  V[SMTP_USER]="$GMAIL_USER"; V[SMTP_PASS]="$GMAIL_APP_PASS"; V[SMTP_FROM]="\"CorpIA <$GMAIL_USER>\""
fi

cp .env.example .env
for k in "${!V[@]}"; do
  grep -qE "^#?[[:space:]]*$k=" .env || { echo "Falta $k en .env.example" >&2; rm -f .env; exit 1; }
  # awk evita problemas de escape con caracteres especiales en los valores
  awk -v k="$k" -v v="${V[$k]}" 'BEGIN{FS=OFS="="} $0 ~ "^#?[ \t]*"k"=" && !hecho {print k"="v; hecho=1; next} {print}' .env > .env.tmp && mv .env.tmp .env
done
chmod 600 .env
echo
echo "Listo: .env creado (permisos 600). Revisa que no falte nada:"
grep -vE '^\s*#|^\s*$' .env | sed -E 's/^((POSTGRES_PASSWORD|APP_DB_PASSWORD|JWT_SECRET|SMTP_PASS)=).*/\1********/'
