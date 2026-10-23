# Despliegue oficial de CorpIA — paso a paso (Hostinger VPS, sin dominio propio todavía)

Complementa a `DESPLIEGUE.md` (que explica la arquitectura y el detalle). Aquí está el camino concreto:
servidor nuevo en Hostinger → CorpIA con HTTPS → base actual migrada → invitaciones por correo.

> Precios y datos de Hostinger vistos el 2026-10-23 en su página de VPS; las promociones cambian: confirma el total y el
> plazo en el carrito antes de pagar.

## 1. Qué contratar

Hace falta un **VPS** (no el hosting compartido): CorpIA corre en Docker.

| Plan KVM | CPU / RAM / disco | Precio promo visto | Para qué |
|---|---|---|---|
| KVM 1 | 1 vCPU · 4 GB · 50 GB NVMe | ~US$ 6,29/mes | Piloto con pocas personas; las compilaciones son lentas |
| **KVM 2 (recomendado)** | **2 vCPU · 8 GB · 100 GB NVMe** | **~US$ 8,99/mes** | Producción: holgura para la base, la API y las actualizaciones |
| KVM 4 | 4 vCPU · 16 GB · 200 GB NVMe | ~US$ 12,69/mes | No hace falta salvo crecer mucho |

Por qué KVM 2: la API + la base usan ~1 GB en reposo, pero construir las imágenes necesita 2–3 GB y el inicio de sesión
(bcrypt) consume CPU cuando entra mucha gente a la vez; 2 vCPU y 8 GB dejan margen sin pagar de más. Incluye respaldos
semanales de Hostinger (se suman a los diarios de CorpIA) y un dominio gratis el primer año.

Al contratar: **sistema operativo «Ubuntu 24.04» simple** (sin paneles ni aplicaciones preinstaladas), y el centro de datos
más cercano a Chile que ofrezca la lista. El precio promocional suele exigir pago adelantado por 12–24 meses y
**sube al renovar**; hay garantía de reembolso de 30 días. Pagar y crear la cuenta lo haces tú.

## 2. Dominio (la dirección web)

- **Con el dominio gratis del plan** (o uno que compres): apunta su registro **A** a la IP del VPS (en el panel de
  Hostinger → DNS) y usa ese nombre, p. ej. `riego.tudominio.com`. Si quieres un `.cl`, se compra aparte (NIC Chile).
- **Mientras tanto, sin dominio:** `crear-env.sh` usa un nombre provisional `IP-con-guiones.sslip.io` (p. ej.
  `203-0-113-10.sslip.io`), que apunta a tu IP, y Caddy le saca el certificado HTTPS. Sirve para el piloto; el nombre
  cambia si cambia la IP y los correos llevarían ese enlace, así que conviene pasar a un dominio propio antes de
  invitar a toda la empresa (cambiarlo es editar `DOMINIO` y `APP_URL` en el `.env` y reiniciar).

## 3. Preparar el acceso (una vez)

1. En tu computador ya existe la llave `~/.ssh/corpia_deploy` (la pública es `~/.ssh/corpia_deploy.pub`). **Nunca
   compartas la privada.**
2. En el panel de Hostinger, al crear el VPS (o en su sección de llaves SSH) pega el contenido de `corpia_deploy.pub`.
3. Anota la **IP pública** del VPS.

## 4. Instalar lo necesario en el servidor (una vez)

```bash
ssh -i ~/.ssh/corpia_deploy root@IP 'bash -s' < ops/servidor/preparar-servidor.sh
```

Instala Docker, abre solo los puertos 22/80/443, activa parches automáticos y fail2ban, crea el usuario `corpia` y la
carpeta `/opt/corpia`.

## 5. Enviar el código y crear la configuración con las claves

```bash
bash scripts/desplegar.sh corpia@IP        # 1.ª vez: envía el código y te dice que falta la configuración
ssh -t -i ~/.ssh/corpia_deploy corpia@IP 'cd /opt/corpia && bash ops/servidor/crear-env.sh'
```

`crear-env.sh` genera las claves **en el servidor** (no pasan por el chat ni por tu computador) y te pregunta: el dominio
(o vacío para el nombre provisional con la IP), el correo y nombre del administrador, y los datos de Gmail.

**Contraseña de aplicación de Gmail** (para que CorpIA envíe las invitaciones; los usuarios usan sus correos
corporativos, que solo reciben el mensaje): cuenta Google → Seguridad → activar la verificación en dos pasos →
«Contraseñas de aplicaciones» → crear una llamada «CorpIA» → copiar las 16 letras. Se escribe solo en el prompt del
script (no se muestra). Gmail permite unos 500 envíos al día, más que suficiente. Si prefieres otra cuenta (p. ej. del
dominio de la empresa) se cambia después en el `.env`.

## 6. Desplegar

```bash
bash scripts/desplegar.sh corpia@IP
```

Hace un respaldo previo (si ya había versión), envía la versión **commiteada**, construye las imágenes, levanta todo y
espera a que esté sano. Verifica en el navegador: `https://TU-DOMINIO/api/salud` debe responder `{"estado":"ok"...}`.

## 7. Migrar tu base actual

En tu computador:

```bash
bash scripts/exportar-base.sh                       # → backups/riego-migracion-FECHA.dump (solo lee)
scp -i ~/.ssh/corpia_deploy backups/riego-migracion-*.dump corpia@IP:/opt/corpia/
ssh -t -i ~/.ssh/corpia_deploy corpia@IP 'cd /opt/corpia && bash ops/servidor/importar-base.sh riego-migracion-FECHA.dump correo-admin@... "Tu Nombre"'
```

- Los datos llegan como **datos normales**: se editan y se borran desde la app igual que los demás (por ejemplo, el
  informe ICC cargado se puede **deshacer** desde «Riego automatizado», y las semanas se pueden vaciar).
- **Contraseñas:** ninguna contraseña vieja sigue valiendo (había una cuenta con la clave inicial antigua). Solo queda activo
  el administrador que indiques; las otras tres cuentas de prueba quedan desactivadas (no se borran) y las reactivas desde
  «Usuarios». Se imprime el **enlace de un solo uso** (72 h) para que el administrador elija su contraseña.
- El script hace un respaldo del servidor antes de restaurar; si algo sale mal, `ops/respaldo/restaurar.sh` lo recupera.

## 8. Primer ingreso y usuarios

1. Abre el enlace del administrador y elige tu contraseña.
2. **Usuarios → probar correo**: debe llegar un correo a tu casilla.
3. **Usuarios → crear**: cada persona recibe en su **correo corporativo** un enlace para elegir su contraseña (72 h).
   Si el correo corporativo lo manda a spam, avisa a TI que acepten los mensajes de tu Gmail; el enlace también se puede
   copiar desde la pantalla de Usuarios cuando el correo no sale.
4. Entra con una cuenta de cada rol y comprueba lo que ve y lo que no.

## 9. Después

- Respaldos: diario automático (02:30) en el servidor + semanal de Hostinger. **Copia los respaldos fuera del servidor**
  de vez en cuando (`DESPLIEGUE.md` §7).
- Actualizar: `git commit` → `bash scripts/desplegar.sh corpia@IP` (respaldo previo incluido).
- Mensual: reconstruir sin caché para traer parches del sistema (`docker compose build --no-cache --pull`, ver auditoría).

## Qué se ensayó antes de contratar

Todo esto se probó **en Docker local** (equivalente al servidor): HTTPS con Caddy (200, HSTS, redirección 80→443, IP real
del cliente con `TRUST_PROXY=2` e ignorando una `X-Forwarded-For` falsa), generación del `.env`, y la migración completa de
tu base (5.249 registros, 4.952 eventos y 528 días de ICC iguales; cuentas viejas sin acceso; la API sin poder alterar
tablas). **Falta probar con el servidor real:** emisión del certificado Let's Encrypt/sslip.io, envío por Gmail y la
entrega a los correos corporativos.
