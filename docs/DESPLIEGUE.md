# Despliegue de CorpIA a producción

Guía para instalar, operar y actualizar CorpIA en un servidor con Docker. Todo lo que aparece acá está
en el repositorio: `docker-compose.yml`, `.env.example`, `backend/Dockerfile`, `frontend/Dockerfile`,
`frontend/nginx.conf`, y la carpeta `ops/`.

> **Estado de las pruebas.** El stack completo se construyó y se probó con Docker Desktop 4.95 (Compose v5.6) en el equipo
> de desarrollo (2026-10-16): imágenes, arranque, base, nginx, respaldos y reinicio. Lo que no se pudo probar (HTTPS real
> con Caddy, SMTP real) está en la sección [Qué se verificó y qué falta](#qué-se-verificó-y-qué-falta). Aun así, haz el primer
> despliegue en el servidor definitivo sin usuarios y recorre la lista de verificación del §3.

---

## 1. Qué se instala

```
 Internet ──► [Caddy: HTTPS]* ──► [web: nginx :8080] ──► [api: NestJS :3000] ──► [db: Postgres 17]
                                        │                                              ▲
                                        └── archivos del frontend                      │
                                                          [respaldo]: pg_dump diario ──┘ → volumen "respaldos"
   [migrar]: aplica migraciones y termina (corre antes de la API)          * solo con --profile https
```

| Servicio | Qué hace | Se expone |
|---|---|---|
| `db` | Postgres 17, datos en el volumen `db_data` | nada (red interna) |
| `migrar` | Aplica migraciones, siembra los datos de referencia **solo si la base está vacía**, y termina | nada |
| `api` | La API. Usa el usuario `corpia_app`, que **no puede cambiar la estructura** de la base | nada (solo `web` le habla) |
| `web` | nginx: sirve el frontend y reenvía `/api/` a la API | puerto `8080` |
| `respaldo` | Copia diaria verificada de la base, con retención | nada |
| `caddy` | HTTPS automático (Let's Encrypt). Opcional | 80 y 443 |

## 2. Requisitos

- Un servidor Linux con **Docker 24+ y Docker Compose v2**. Mínimo recomendado: 2 vCPU, 2 GB de RAM, 20 GB de disco.
- Para HTTPS: un dominio apuntando al servidor y los puertos 80 y 443 abiertos.
- Para correos: los datos SMTP de un proveedor (Gmail, Office 365, Brevo, Resend, el SMTP de la empresa…).

## 3. Primer despliegue

```bash
git clone <repositorio> corpia && cd corpia
cp .env.example .env
```

Completa `.env` (cada variable está comentada). Los secretos se generan así:

```bash
node -e "console.log(require('crypto').randomBytes(36).toString('base64url'))"   # una vez por cada clave
```

Necesitas, como mínimo: `POSTGRES_PASSWORD`, `APP_DB_PASSWORD` (distinta), `JWT_SECRET`, `APP_URL`
(con `https://`), `ADMIN_INICIAL_EMAIL` y `ADMIN_INICIAL_NOMBRE`. Usa claves de letras, números, `-` y `_`
(los caracteres como `@`, `/` o `:` rompen la dirección de la base).

Levantar:

```bash
docker compose up -d --build
docker compose ps                  # todo debe quedar "healthy" / "running"
docker compose logs migrar         # ← aquí está el enlace para el primer administrador
```

`migrar` imprime **un enlace de un solo uso (vale 72 horas)** para que el administrador elija su contraseña.
No existe ninguna clave inicial. Si el enlace venció o se perdió:

```bash
docker compose run --rm migrar npm run crear-admin -- --email correo@dominio.cl --nombre "Nombre Apellido"
```

### Con HTTPS automático (recomendado)

En `.env`: `DOMINIO=riego.tudominio.cl`, `APP_URL=https://riego.tudominio.cl`, `WEB_BIND=127.0.0.1`, `TRUST_PROXY=2`. Luego:

```bash
docker compose --profile https up -d --build
```

Si ya hay otro proxy o balanceador con HTTPS en la empresa, no uses el perfil: apúntalo al puerto `8080`
(`TRUST_PROXY=1`) y deja `COOKIE_SECURE=true`.

### Verificación del primer arranque

1. `https://tu-dominio/api/salud` responde `{"estado":"ok"…}` (si responde 503, la API no ve la base).
2. Entra con el enlace del administrador y elige la contraseña.
3. En **Usuarios → probar correo** debe llegar un correo a tu casilla. Si no llega, mira `docker compose logs api`:
   al arrancar escribe `SMTP listo` o el motivo del fallo.
4. Crea una cuenta de prueba: la persona recibe un correo con un enlace para elegir su contraseña.
5. En **Riego automatizado** sube un informe del ICC de prueba y deshazlo.

## 4. Correo (invitaciones y recuperación de contraseña)

- **Crear una cuenta** (o restablecer el acceso desde **Usuarios**) manda un correo con un **enlace de un solo uso, vigente
  72 horas**, para que la persona elija su contraseña. **Nadie conoce una clave inicial** y el correo no contiene contraseñas.
- **«Olvidé mi contraseña»** manda un enlace vigente 30 minutos.
- Si el correo no puede salir (SMTP sin configurar o caído), la cuenta se crea igual y **la pantalla de Usuarios muestra el
  enlace una sola vez** para entregarlo a mano. En producción, el enlace no se escribe en los registros.
- Variables: `SMTP_HOST`, `SMTP_PORT` (587), `SMTP_SECURE` (`true` solo para 465), `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`.
  - Gmail: `smtp.gmail.com` / 587 / usuario = el correo / clave = *contraseña de aplicación* (16 letras).
  - Office 365: `smtp.office365.com` / 587.
- **Para que no caigan en spam:** envía desde un dominio propio y configura en su DNS los registros **SPF** y **DKIM** (el proveedor
  los entrega) y, idealmente, **DMARC**. Sin eso, muchos buzones corporativos rechazan o esconden el correo.

## 5. Seguridad

Lo que ya está resuelto en el código y la infraestructura:

| Riesgo | Cómo se cubre |
|---|---|
| **Inyección SQL** | Todo acceso a la base es por Prisma (consultas parametrizadas). La única SQL escrita a mano son 4 plantillas etiquetadas con parámetros; una prueba automática (`src/seguridad/sql-crudo.spec.ts`) **falla el build** si alguien agrega `$queryRawUnsafe`, `Prisma.raw` o SQL armada con texto. |
| Aunque algo fallara | La API usa `corpia_app`: puede leer y escribir datos, **no puede** borrar/crear/alterar tablas, vaciarlas (`TRUNCATE`), crear usuarios, ni leer archivos del servidor (probado). Las migraciones las aplica otro usuario (`migrar`). |
| Contraseñas | Sin clave inicial; enlaces de 256 bits de un solo uso; política de contraseñas; bloqueo de cuenta tras 5 fallos; bcrypt costo 12. |
| Sesión | Cookie `httpOnly` + `SameSite=Strict` + `Secure`; las escrituras exigen un header propio (CSRF). |
| Fuerza bruta / abuso | Límite por IP en login (30/min por defecto en el compose), en recuperación (5 / 15 min, porque manda correo), en la subida de informes (12/min) y un tope grueso adicional en nginx. |
| Archivos subidos | Solo administradores; 8 MB; 50.000 filas; texto por evento acotado; `.xlsx` con tope de tamaño descomprimido (anti «bomba zip»); se lee solo como valores (sin fórmulas ni macros). |
| Contenedores | Sin root, sistema de archivos de solo lectura, sin capacidades extra, base **sin puertos publicados**, límites de memoria. |
| Configuración | La API **no arranca** en producción con un secreto débil o direcciones locales (`src/lib/entorno.ts`), y escribe avisos si falta algo. |
| Cabeceras | CSP, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, HSTS (con Caddy), `Cache-Control: no-store` en la API. |

**Operación:**
- Rota `JWT_SECRET` si se filtra (todos tendrán que volver a entrar). Cambiar `POSTGRES_PASSWORD`/`APP_DB_PASSWORD` exige además
  `ALTER ROLE` en la base ya creada (el script de roles solo corre al crear el volumen).
- Desactiva a quien deja la empresa desde **Usuarios** (sus sesiones se cierran al instante).
- La bitácora (**Usuarios → bitácora**) registra accesos, cambios de clave y toda escritura sobre los datos.
- Mantén el servidor al día (`apt upgrade`) y reconstruye las imágenes de vez en cuando (`docker compose build --no-cache --pull`: con caché no se reaplican los parches del sistema).

> **Auditoría de seguridad y fallos (2026-10-16):** ver `docs/AUDITORIA-2026-10-16.md` — 10 rondas (dependencias, permisos, entradas, sesión/JWT, correos, archivos, fechas, resiliencia, interfaz, imágenes) con 18 hallazgos corregidos. Con la base caída la API responde **503** (no 500) y la interfaz muestra «El servicio no está disponible» con **Reintentar**.

## 6. Rendimiento y datos

Parámetros del compose (para un servidor de 2 GB; en `.env` se pueden subir):

- **Postgres:** `shared_buffers=384MB`, `effective_cache_size=1GB`, `work_mem=8MB`, `max_connections=60`, `wal_compression`,
  `random_page_cost=1.1` (SSD), y el registro de consultas de más de 0,5 s. Al usuario de la API se le fijan tiempos máximos
  (consulta 120 s, espera de candado 30 s, transacción inactiva 60 s) para que nada deje la base colgada.
- **API:** pool de 20 conexiones (`DB_POOL`), memoria de Node acotada, cierre ordenado al detener el contenedor (termina lo que está en curso).
- **nginx:** compresión de JSON/JS/CSS, archivos con huella guardados 1 año, `index.html` sin caché (un despliegue nuevo llega a todos),
  subidas hasta 10 MB y esperas de hasta 120 s.
- **Concurrencia:** guardar el plan de una semana y cargar un informe del ICC están serializados por la base (candado), así que dos
  personas guardando a la vez no se pisan ni reciben falsos «conflictos».
- **Carga y descarga de archivos:** el informe del ICC (hasta 10.000 filas, el máximo que exporta) se procesa en ~5 s; los Excel y PDF
  del programa diario y del resumen se generan en el navegador (no cargan al servidor) y sus librerías se bajan solo al exportar
  (la página inicial pesa ~107 KB comprimidos).
- **Cuándo escalar:** con la medición de 50 usuarios simultáneos (ver abajo) sobra capacidad; si el uso crece mucho, sube
  `DB_MEM_LIMIT`/`PG_SHARED_BUFFERS` y las CPU del servidor antes de tocar nada más.

Resultados de la prueba de carga (`npm run carga`, en `backend/`, sobre una base aparte): ver `docs/prueba-carga-resultados.json`.

## 7. Respaldos y recuperación

- El servicio `respaldo` hace un `pg_dump` **todos los días a las 02:30** (`HORA_RESPALDO`), lo **verifica** (`pg_restore --list`),
  y borra los de más de 30 días (`RETENCION_DIAS`). Quedan en el volumen `respaldos`.
- **Copia externa cifrada** (un servidor que se pierde se lleva sus respaldos). Con estas variables en `.env`, cada respaldo
  diario se cifra con `age` y se sube a un bucket S3 o compatible. Sin ellas, los respaldos quedan solo en el servidor.
  1. Crea las claves **en tu computador**, no en el servidor: `age-keygen -o corpia-respaldo.key`. Guarda ese archivo en un
     lugar seguro (por ejemplo, el gestor de contraseñas): **sin él la copia externa no se puede leer**.
  2. Crea el bucket y una llave que solo pueda escribir en él. Define ahí la retención y el bloqueo contra borrado.
  3. Completa `RESPALDO_CLAVE_PUBLICA` (la que empieza con `age1…`) y `RESPALDO_S3_*`, y luego:
  ```bash
  docker compose up -d respaldo
  docker compose exec respaldo respaldo.sh fuera
  ```
  Para leer una copia: `age -d -i corpia-respaldo.key riego-….dump.age > riego.dump`.
- **Avisos:** si falla el respaldo, la copia externa o la prueba mensual, llega un correo a `RESPALDO_AVISAR_A` (por defecto, el
  primer administrador). Usa el mismo SMTP de la app: compruébalo con `docker compose exec respaldo respaldo.sh probar-aviso`.
- **Prueba mensual:** el día 1 se restaura el último respaldo en una base temporal, se comparan las tablas con la real y se borra
  la temporal. A mano: `docker compose exec respaldo respaldo.sh probar`.
- **Un respaldo solo vale si se puede restaurar.** Pruébalo de vez en cuando, en una base nueva (nunca sobre la que está en uso):
  ```bash
  docker compose exec respaldo restaurar.sh /respaldos/riego-AAAAMMDD-HHMMSS.dump riego_prueba
  docker compose exec db psql -U postgres -d riego_prueba -c "select count(*) from registro_riego"
  docker compose exec db dropdb -U postgres riego_prueba
  ```
- **Recuperar tras un desastre:** levanta un servidor nuevo con el mismo `.env`, detén `api`, restaura el respaldo más reciente
  (`pg_restore --clean --if-exists --no-owner -U postgres -d riego < archivo.dump`) y vuelve a levantar. Pérdida máxima: hasta 24 h
  (baja la frecuencia en `respaldo.sh` si se necesita menos).
- **Un respaldo manual** antes de cualquier cambio grande: `docker compose exec respaldo respaldo.sh ahora`.
- **Nunca** uses `docker compose down -v`: borra el volumen con todos los datos.

### Llevar los datos que hoy están en el computador de desarrollo

```bash
# en el equipo actual (PostgreSQL 17):
pg_dump --format=custom --no-owner -U postgres -d riego -f riego-actual.dump
# copiar el archivo al servidor, y allí:
docker compose stop api web
docker compose exec -T db pg_restore --clean --if-exists --no-owner -U postgres -d riego < riego-actual.dump
docker compose up -d            # `migrar` aplica lo que falte y la API vuelve a arrancar
```

Como el seed no vuelve a sembrar una base que ya tiene datos, lo restaurado no se pisa. El usuario `corpia_app` ve las tablas
restauradas automáticamente (permisos por defecto sobre lo que crea el dueño).

## 8. Actualizar a una versión nueva

```bash
git pull
docker compose exec respaldo respaldo.sh ahora      # respaldo previo
docker compose up -d --build                        # `migrar` aplica las migraciones nuevas antes de que arranque la API
docker compose ps && curl -fsS https://tu-dominio/api/salud
```

**Volver atrás:** `git checkout <versión anterior>` y `docker compose up -d --build`. Si la versión nueva trajo una migración,
restaura el respaldo previo (las migraciones de CorpIA solo agregan; no borran datos). Desde `20261228000000_programa_diario_inicio`
restaurarlo es **obligatorio**, y se pierde lo guardado después: la versión anterior muestra a otra hora los días de programación
diaria guardados con la nueva y casi ninguno se puede volver a guardar. Es preferible corregir hacia adelante.

## 9. Monitoreo

- `GET /api/salud` (público, sin datos): 200 si la API y la base responden, 503 si no. Apúntale un monitor externo (UptimeRobot, etc.).
- `docker compose ps`: cada servicio tiene *healthcheck*; el de `respaldo` queda *unhealthy* si el último respaldo tiene más de 36 h.
- `docker compose logs -f api` (con rotación: 5 archivos de 10 MB por servicio).
- Consultas lentas de Postgres: `docker compose logs db | grep duration`.

## 10. Qué se verificó y qué falta

**Verificado** (en el equipo de desarrollo, con PostgreSQL 17 real y la API compilada y podada como en la imagen, `NODE_ENV=production`):

- Construcción de la API como la hace el Dockerfile (`npm ci` → `prisma generate` → build → `npm prune --omit=dev`) y arranque del resultado.
- Script de roles (`ops/postgres/init/01-roles.sh`) sobre un Postgres 17: el usuario `corpia_app` creado; la API funciona con él y **no puede** alterar la estructura (10 intentos, todos rechazados).
- Migraciones + seed: el seed no vuelve a sembrar una base con datos; el administrador inicial entra por enlace (sin clave por defecto).
- Correo contra un servidor SMTP real (en proceso): la invitación llega, con el enlace y sin contraseña; con credenciales malas o SMTP caído el flujo sigue.
- Subida del informe del ICC (10.000 filas en ~5 s), 12 guardados simultáneos del plan, 112 peticiones con cargas de inyección SQL (sin errores, sin daño a la base, sin retardos de `pg_sleep`).
- Respaldo y restauración (`respaldo.sh`/`restaurar.sh`) con PostgreSQL 17 real: el respaldo (lectura de solo lectura de la base `riego`, 924 KB) se restauró en una base nueva y **las filas de todas las tablas coinciden**; restaurar sobre una base que ya existe se niega; un respaldo cortado se rechaza (la verificación lee el archivo completo, no solo el índice) y una restauración fallida borra la base a medio crear.
- Prueba de carga con 50 usuarios simultáneos, 60 s por fase, contra la API compilada: 0 errores y 0 respuestas fuera de 2xx en lectura, estrés (20 % de guardados) y ritmo real. Resultados en `docs/prueba-carga-resultados.json`. Las latencias dependen de la máquina (en esta, con otros programas abiertos, ~128 solicitudes/s en lectura con p50 352 ms; el inicio de sesión de 50 personas a la vez tarda segundos porque bcrypt es costoso a propósito). Un servidor dedicado debería quedar mejor; conviene repetir la prueba allí.
- Arranque de la API en producción con configuración inválida (sin `JWT_SECRET`, secreto corto, `APP_URL`/`CORS_ORIGIN` locales): se niega a arrancar (código de salida 1) y explica por qué.
- Compilación del frontend desde una copia con las exclusiones de `frontend/.dockerignore` (sin `src/pruebas`, tests ni `prueba.html`): termina sin errores. Sintaxis de los scripts `sh` y estructura de `docker-compose.yml` (servicios, dependencias, volúmenes, variables) revisadas con un analizador.

**Verificado en Docker real** (Docker Desktop 4.95 sobre WSL 2, 4 CPU, 6 GB para Docker):

- `docker compose build` sin errores (las 4 imágenes: API 547 MB, web 77 MB, respaldo 423 MB, migraciones 1,4 GB) y `docker compose up -d`: db, api, web y respaldo `healthy`; `migrar` termina con código 0 tras aplicar las 7 migraciones y deja el enlace del primer administrador.
- `nginx -t` correcto. A través de nginx: `/api/salud` 200, cabeceras de seguridad (CSP, nosniff, X-Frame-Options, Referrer-Policy), JS comprimido con gzip y con caché de 1 año, `index.html` sin caché, rutas del frontend caen en `index.html`.
- Usuario de la API (`corpia_app`) dentro del contenedor: no puede `DROP`, `TRUNCATE`, `ALTER`, crear tablas, roles ni extensiones, ni leer archivos del servidor (`pg_read_file`, `COPY … TO`); tiene los tiempos máximos configurados.
- Flujo completo por nginx: el administrador elige su contraseña con el enlace (`Corpia123` rechazada, el enlace no se reutiliza), login con cookie `HttpOnly` + `SameSite=Strict`, crear cuenta (sin SMTP devuelve el enlace al administrador), subir el informe de muestra del ICC (197 eventos, 230 ms), deshacerlo, y rechazo de un archivo de 11 MB con 413.
- Cargas de inyección SQL a través de nginx: sin errores 500, sin retardos y con la tabla de usuarios intacta.
- Respaldo dentro del contenedor, verificación, restauración en una base nueva (mismas filas), negativa a pisar una base existente.
- `docker compose stop api` termina en menos de 1 s con código 143 (SIGTERM atendido, sin `SIGKILL`); `down` + `up` sin `-v` conserva los datos.
- Memoria en reposo: api 57 MB, db 39 MB, web 5 MB, respaldo 1 MB.

**Pendiente** (depende de tu servidor y proveedor):

- HTTPS real con Caddy (necesita dominio y puertos 80/443 públicos): el perfil `https` valida su configuración pero no se levantó.
- El envío con un proveedor SMTP real (Gmail, Office 365…) y la entrega a buzones corporativos (SPF/DKIM). Se probó el cliente SMTP contra un servidor de pruebas y el aviso cuando no hay SMTP.
- La prueba de carga en el hardware definitivo.

Lista para el primer despliegue: `docker compose build` sin errores → `docker compose up -d` → todo `healthy` → `curl /api/salud` → entrar con el enlace del administrador →
probar correo → crear una cuenta de prueba → subir un informe del ICC → restaurar un respaldo en una base de prueba.

> **Ojo con los registros de `migrar`:** `docker compose down` elimina los contenedores y con ellos el enlace del primer administrador. Si lo perdiste,
> genera otro con `docker compose run --rm migrar npm run crear-admin -- --email correo --nombre "Nombre"`.
