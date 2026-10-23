#!/bin/bash
# Despliega la versión ACTUAL del repositorio (lo que está commiteado en HEAD) al servidor por SSH.
#
#   bash scripts/desplegar.sh corpia@IP_O_DOMINIO [llave_ssh]
#
# - Envía el código con `git archive` (no hace falta publicar el repositorio en ningún sitio).
# - NO toca el .env del servidor ni los volúmenes de datos (base y respaldos).
# - Si hay una versión corriendo, hace un respaldo de la base antes de actualizar.
# - Reconstruye las imágenes y espera a que todo quede sano; si algo falla, lo dice y no deja a medias el sitio viejo
#   sin aviso (los datos nunca se borran).
set -euo pipefail

DESTINO="${1:?Uso: bash scripts/desplegar.sh usuario@servidor [llave_ssh]}"
LLAVE="${2:-$HOME/.ssh/corpia_deploy}"
CARPETA="/opt/corpia"
cd "$(git rev-parse --show-toplevel)"

[ -f "$LLAVE" ] || { echo "No encuentro la llave SSH $LLAVE" >&2; exit 1; }
if [ -n "$(git status --porcelain)" ]; then
  echo "Hay cambios sin commitear: se despliega lo commiteado (HEAD), no esos cambios." >&2
  git status --short | head -10 >&2
  [ "${ACEPTO:-0}" = "1" ] || { echo "Commitea primero, o repite con ACEPTO=1 para continuar de todos modos." >&2; exit 1; }
fi
VERSION="$(git rev-parse --short HEAD)"
SSH=(ssh -i "$LLAVE" -o StrictHostKeyChecking=accept-new -o ServerAliveInterval=30 "$DESTINO")

echo "==> Verificando conexión"
"${SSH[@]}" "true"

echo "==> Respaldo previo (si ya hay una versión en marcha)"
"${SSH[@]}" "cd $CARPETA && (docker compose ps --status running respaldo 2>/dev/null | grep -q respaldo && docker compose exec -T respaldo respaldo.sh ahora) || echo '   (primer despliegue: sin respaldo previo)'"

echo "==> Enviando versión $VERSION"
"${SSH[@]}" "mkdir -p $CARPETA && find $CARPETA -mindepth 1 -maxdepth 1 ! -name .env ! -name .env.bak -exec rm -rf {} +"
git archive --format=tar HEAD | "${SSH[@]}" "tar -x -C $CARPETA"
"${SSH[@]}" "echo $VERSION > $CARPETA/VERSION"

# Primer despliegue: el código ya está en el servidor, pero falta la configuración con las claves (se crea ahí, con
# secretos aleatorios, y nunca viaja desde este computador).
if ! "${SSH[@]}" "test -f $CARPETA/.env"; then
  echo
  echo "Código enviado, pero falta la configuración en el servidor. Ejecútala (te pregunta dominio, correo y Gmail):"
  echo "  ssh -t -i $LLAVE $DESTINO 'cd $CARPETA && bash ops/servidor/crear-env.sh'"
  echo "y luego vuelve a ejecutar:  bash scripts/desplegar.sh $DESTINO"
  exit 0
fi

echo "==> Construyendo y arrancando (la primera vez tarda varios minutos)"
"${SSH[@]}" "cd $CARPETA && docker compose --profile https build --pull && docker compose --profile https up -d"

echo "==> Esperando a que todo quede sano"
for i in $(seq 1 40); do
  estado="$("${SSH[@]}" "cd $CARPETA && docker compose --profile https ps --format '{{.Service}}={{.Status}}'" | tr '\n' ' ')"
  if ! grep -qE "unhealthy|starting|Restarting" <<<"$estado" && grep -q "api=Up" <<<"$estado" && grep -q "web=Up" <<<"$estado"; then break; fi
  sleep 6
done
echo "$estado" | tr ' ' '\n' | sed 's/^/   /'
"${SSH[@]}" "cd $CARPETA && docker compose --profile https ps -a --format '{{.Service}}: {{.Status}}'" | grep -E "migrar" | sed 's/^/   /'
echo
echo "Versión $VERSION desplegada. Prueba:  https://\$(dominio)/api/salud"
