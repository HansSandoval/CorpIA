#!/bin/bash
# Prepara un servidor Ubuntu 24.04 LTS NUEVO para correr CorpIA. Se ejecuta UNA vez, como root:
#
#   ssh root@IP 'bash -s' < ops/servidor/preparar-servidor.sh
#
# Qué hace: actualiza el sistema, instala Docker (repositorio oficial), abre solo los puertos 22/80/443, activa
# parches automáticos y fail2ban, crea el usuario `corpia` (sin contraseña, solo por llave SSH) y la carpeta
# /opt/corpia. Es seguro repetirlo. NO toca datos de la aplicación.
set -euo pipefail

[ "$(id -u)" -eq 0 ] || { echo "Ejecútalo como root." >&2; exit 1; }
. /etc/os-release
[ "${ID:-}" = "ubuntu" ] || { echo "Pensado para Ubuntu (detectado: ${ID:-?})." >&2; exit 1; }
export DEBIAN_FRONTEND=noninteractive

echo "==> Actualizando el sistema"
apt-get update -qq
apt-get -y -qq upgrade
apt-get -y -qq install ca-certificates curl gnupg ufw fail2ban unattended-upgrades tzdata

echo "==> Instalando Docker (repositorio oficial)"
if ! command -v docker >/dev/null 2>&1; then
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${VERSION_CODENAME} stable" \
    > /etc/apt/sources.list.d/docker.list
  apt-get update -qq
  apt-get -y -qq install docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
systemctl enable --now docker

echo "==> Usuario corpia y carpeta /opt/corpia"
id corpia >/dev/null 2>&1 || adduser --disabled-password --gecos "CorpIA" corpia
usermod -aG docker corpia
install -d -o corpia -g corpia -m 0750 /opt/corpia
# La misma llave SSH con la que entraste como root queda autorizada para `corpia`.
if [ -f /root/.ssh/authorized_keys ]; then
  install -d -o corpia -g corpia -m 0700 /home/corpia/.ssh
  install -o corpia -g corpia -m 0600 /root/.ssh/authorized_keys /home/corpia/.ssh/authorized_keys
fi

echo "==> Firewall (solo SSH, HTTP y HTTPS)"
ufw --force reset >/dev/null
ufw default deny incoming >/dev/null
ufw default allow outgoing >/dev/null
ufw allow 22/tcp >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw --force enable >/dev/null

echo "==> Parches automáticos, fail2ban, zona horaria y memoria de respaldo (swap)"
dpkg-reconfigure -f noninteractive unattended-upgrades >/dev/null 2>&1 || true
systemctl enable --now fail2ban
timedatectl set-timezone America/Santiago
if [ "$(swapon --show --noheadings | wc -l)" -eq 0 ] && [ "$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)" -lt 3500 ]; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi
# Docker no debe publicar nada por su cuenta saltándose el firewall: el compose ya no publica la base ni la API.

echo
echo "Listo. Versiones:"
docker --version
docker compose version
ufw status | head -8
echo
echo "Siguiente paso (desde tu computador):  bash scripts/desplegar.sh corpia@IP"
