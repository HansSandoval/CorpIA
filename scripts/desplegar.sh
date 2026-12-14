#!/bin/bash
# Despliega la versión ACTUAL del repositorio (lo que está commiteado en HEAD) al servidor por SSH.
#
#   bash scripts/desplegar.sh corpia@IP_O_DOMINIO [llave_ssh]
#
# - Envía el código con `git archive` (no hace falta publicar el repositorio en ningún sitio).
# - NO toca el .env del servidor ni los volúmenes de datos (base y respaldos).
# - Si hay una base con datos, hace un respaldo antes de actualizar; si el respaldo falla, NO despliega.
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

echo "==> Respaldo previo"
# Tres casos distintos: sin base todavía (primer despliegue), base con el servicio de respaldo andando, o base sin él.
SITUACION="$("${SSH[@]}" "if ! docker volume inspect corpia_db_data >/dev/null 2>&1; then echo nueva; elif cd $CARPETA 2>/dev/null && docker compose ps --status running --services 2>/dev/null | grep -qx respaldo; then echo respaldable; else echo sin-servicio; fi")"
case "$SITUACION" in
  nueva) echo "   (primer despliegue: todavía no hay base que respaldar)" ;;
  respaldable)
    if ! "${SSH[@]}" "cd $CARPETA && docker compose exec -T respaldo respaldo.sh ahora"; then
      echo "El respaldo previo FALLÓ: no se despliega nada y el sitio sigue como estaba." >&2
      echo "Revisa el espacio en disco y:  docker compose logs respaldo" >&2
      exit 1
    fi ;;
  *)
    echo "Hay una base con datos pero no pude respaldarla (el servicio «respaldo» no está corriendo): no se despliega." >&2
    echo "Levántalo en el servidor:  cd $CARPETA && docker compose up -d respaldo" >&2
    exit 1 ;;
esac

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
