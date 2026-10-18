# Auditoría completa — 2026-10-16

Registro vivo: cada ronda anota qué se probó, qué se encontró y qué se corrigió. Si se interrumpe, retomar en la primera ronda sin ✅.

| # | Ronda | Estado |
|---|---|---|
| 1 | Dependencias (npm audit), secretos en el repo, patrones peligrosos (XSS, eval, SQL crudo) | ✅ |
| 2 | Matriz de permisos: cada endpoint × (sin sesión, rol general, auditor, admin_campo, admin) | ✅ |
| 3 | Validación de entradas: JSON roto, tipos erróneos, valores extremos, fechas, contaminación de prototipos | ✅ |
| 4 | Sesión y JWT: manipulados, expirados, usuario desactivado, bloqueo, CSRF, CORS | ✅ |
| 5 | Correos y exportaciones: HTML en nombres, inyección de fórmulas en Excel/CSV | ✅ |
| 6 | Archivos subidos: .xls dañados, .xlsx bomba, extensión falsa, vacíos | ✅ |
| 7 | Fechas y zona horaria (America/Santiago, cambio de hora, semanas ISO, fin de año) | ✅ |
| 8 | Resiliencia: base caída/recuperada, API reiniciada, candados, tiempos máximos | ✅ |
| 9 | Frontend: errores de red, estados vacíos, accesibilidad, teléfono | ✅ |
| 10 | Imágenes Docker: vulnerabilidades, usuario no root, sistema de archivos | ✅ |

## Hallazgos

### Ronda 1 — dependencias, secretos, patrones ✅
- `npm audit --omit=dev`: backend 2 moderadas (`@nestjs/core`/`platform-express`, GHSA-36xv-jgw5-4q75: inyección de saltos de línea en **Server-Sent Events**; el código no usa `@Sse` → no explotable; el arreglo exige saltar a Nest 11, cambio mayor, se deja). Frontend 2 moderadas (`uuid` dentro de `exceljs`, solo con el parámetro `buf`, que no se usa).
- Con dependencias de desarrollo hay además `esbuild`, `ajv`, `braces`, `glob` (herramientas de compilación/pruebas; no están en la imagen de producción, que usa `npm prune --omit=dev`).
- `xlsx` está en 0.20.3 (la versión corregida de SheetJS; la de npm 0.18.5 tiene CVE conocidos).
- Riesgo operativo: `npm ci` baja `xlsx` desde `cdn.sheetjs.com`; si ese sitio cae, el build de la imagen falla. Mitigación posible: copiar el `.tgz` al repositorio.
- Sin secretos reales versionados (solo marcadores `TU_PASSWORD`); `.env` ignorado por git. Sin `eval`, `innerHTML`, `dangerouslySetInnerHTML`, ni `child_process` en el código de producción; el navegador solo guarda en `localStorage` datos del banco de pruebas/plan, nunca tokens (la sesión va en cookie `HttpOnly`).

### Ronda 2 — matriz de permisos ✅
- 41 endpoints × 6 perfiles (anónimo, admin, general, auditor, admin_campo con campo, …) contra el Docker real: 205 de 206 combinaciones como se espera (anónimo siempre 401; auditor nunca modifica; solo admin toca `/usuarios`; subir/deshacer informe ICC solo admin y admin de campo).
- Un admin de campo sin campo asignado no se puede crear (400), así que ese perfil no existe.
- **Observación (diseño, no fallo):** `POST …/resumen/ejecutivo/enviar` lo puede usar también el auditor (está documentado: no modifica datos) y acepta destinatarios arbitrarios. Queda en bitácora y tiene límite de 10 envíos / 10 min por IP. Mejora opcional: limitar los destinatarios a los dominios de la empresa.

### Ronda 3 — validación de entradas ✅ (6 hallazgos corregidos)
Fuzz contra el Docker real: ~10.700 peticiones (JSON roto/anidado/enorme, `__proto__`, rutas y consultas raras, mutación de cada celda de los cuerpos válidos del plan, programa diario, ETo histórico, riego largo y ayuda, límites de cuentas y contraseñas).
| # | Hallazgo | Efecto | Corrección |
|---|---|---|---|
| 3.1 | Texto con carácter NUL (`\u0000`) en cualquier campo que se guarda | 500 (Postgres no puede guardarlo) | `EntradaSeguraPipe` global: 400 |
| 3.2 | Sustituto Unicode suelto (`\ud800`) en login y en crear usuario | 500 | ídem |
| 3.3 | JSON anidado miles de niveles (también sin sesión, en `/auth/login`) | 500 por desborde de pila en `ValidationPipe` | ídem (recorrido iterativo, máximo 16 niveles) |
| 3.4 | `?lunes=9999-12-31` | 500 | `IsIsoDate` acepta solo 1990–2100 |
| 3.5 | ETo histórico > 9.999,99 | 500 (la columna es `Decimal(6,2)`) | `@Max(1000)` |
| 3.6 | Contraseñas de más de 72 bytes: bcrypt ignora el resto, así que bastaban los primeros 72 caracteres para entrar | debilidad | la política rechaza > 72 bytes |

Sin hallazgo: el formato de errores no filtra trazas ni SQL; `x-corpia` se exige en toda escritura; los límites de nombre/correo/rol/campos asignados responden 400/409; el login no permite enumerar cuentas (mismo mensaje y mismo tiempo, 292 vs 296 ms); `olvide-password` responde igual exista o no la cuenta.
Pruebas nuevas: `src/seguridad/entrada-segura.pipe.spec.ts`, `src/auth/politica-password.spec.ts`.

### Ronda 4 — sesión, JWT, CORS ✅ (2 hallazgos corregidos, 1 decisión pendiente)
Contra el Docker real, firmando tokens con el secreto del `.env` (sin imprimirlo): firma ajena, `alg=none`, expirado, `tv` distinto, `sub` inexistente, basura, cortado → todos 401.
| # | Hallazgo | Efecto | Corrección |
|---|---|---|---|
| 4.1 | JWT con firma válida pero `sub` que no es UUID (objeto, `' OR 1=1 --`) | 500 (llegaba a Prisma) | `payloadValido()`: `sub` UUID, `tv` entero → 401 |
| 4.2 | JWT con firma válida pero sin `exp` | se aceptaba para siempre | `exp` obligatorio → 401 |
| 4.3 | **Logout no invalida el token en el servidor**: solo borra la cookie del navegador; un token robado sigue valiendo hasta 8 h (o hasta que cambie la clave/rol) | decisión de diseño | pendiente: subir `tokenVersion` al cerrar sesión (cierra todas las sesiones del usuario) |
Sin hallazgo: cambiar rol, desactivar usuario o cambiar contraseña cierran las sesiones antiguas al instante; bloqueo de cuenta tras fallos (mismo mensaje que usuario inexistente); CORS no refleja orígenes ajenos; toda escritura exige `x-corpia` (también rechaza formularios clásicos de otro sitio).
Pruebas nuevas: `src/auth/payload-sesion.spec.ts`.

### Ronda 5 — correos y exportaciones ✅ (sin hallazgos)
- Las plantillas de correo escapan HTML (`esc()`) en nombre, correo y enlaces; el enlace se arma con `APP_URL` (no con la cabecera `Host`), así que no se puede envenenar. Destinatarios: máximo 10, formato validado.
- Excel: `exceljs` guarda `=HYPERLINK(...)` como texto (celda de tipo cadena), no como fórmula. El CSV del plan semanal (`celdaCsv`) ya antepone `'` a celdas que empiezan con `=`, `+`, `-` o `@` y escapa comillas, `;` y saltos de línea; además solo exporta códigos de bloque y horas.

### Ronda 6 — archivos subidos ✅ (2 hallazgos corregidos)
Docker real, vía nginx. 12 archivos inválidos (0 bytes, texto, PDF/EXE/HTML/JSON falsos, bytes aleatorios, `.xls` cortado o con bytes corruptos, zip vacío) → todos 400 con mensaje claro en < 100 ms. Formularios mal armados, nombres con `../`, NUL, HTML, SQL, 300 caracteres. Subir el mismo informe varias veces y 5 a la vez deja **una sola carga** (la nueva reemplaza a la solapada) y sin eventos duplicados. El límite de 12 subidas/min por IP responde 429.
| # | Hallazgo | Efecto | Corrección |
|---|---|---|---|
| 6.1 | Formulario con el archivo en un campo que no se llama `archivo` | 500 (`MulterError` sin traducir) | el filtro global traduce `MulterError` a 400 (413 si es de tamaño) |
| 6.2 | Nombre con tildes/ñ/emoji se guardaba corrupto (`Ã±andÃº`): multer lo lee como latin1 | nombre ilegible en el historial | `nombreDeArchivo()` recupera el UTF-8 |
Pruebas nuevas: `nombreDeArchivo` en `lector-xls.spec.ts`.

### Ronda 7 — fechas y zona horaria ✅ (sin hallazgos)
- Las fechas del plan son fechas civiles `YYYY-MM-DD` calculadas en UTC (no dependen de la zona ni del cambio de hora). Nueva `src/lib/fecha-limites.spec.ts` (cambios de hora de Chile 5-sep y 4-abr, fin de año, bisiestos/2100, semana ISO 53 de 2026, `lunesDe` en domingo y en cambio de año) pasa idéntica con `TZ` = America/Santiago, UTC, Pacific/Kiritimati (+14), Pacific/Auckland y America/Los_Angeles.
- El contenedor de la API corre con `TZ=America/Santiago` (el «hoy» no se adelanta de noche); la base también.
- Frontend: no hay `new Date("YYYY-MM-DD")` sobre fechas civiles (el error clásico de un día de diferencia); los `new Date(iso)` son de marcas de tiempo completas.

### Ronda 8 — resiliencia ✅ (1 hallazgo corregido)
Docker real: se detiene la base con la API en marcha, se vuelve a levantar, se corta Postgres de golpe (`kill -9`) y se reinicia.
| # | Hallazgo | Efecto | Corrección |
|---|---|---|---|
| 8.1 | Con la base caída, `login` y cualquier consulta daban **500** «Error de base de datos» | parece un fallo de programa | el filtro global devuelve **503** «no disponible por un momento» (P1001/P1002/P1008/P1017/P2024, error de inicialización, `statement timeout`/`lock timeout`); choque de transacciones (P2034) → 409 reintentable |
- Sin hallazgo: al volver la base la API se recupera sola, sin reiniciarla (3 de 3 `salud` en 200); tras el corte brusco Postgres hace su recuperación automática (`automatic recovery in progress` / `redo done`) y los datos siguen (usuarios y registros intactos); el frontend (nginx) sigue sirviendo mientras la base está caída.
- Límite de la prueba: `docker kill` cuenta como detención manual y Docker **no** aplica `restart: unless-stopped` en ese caso, así que no se pudo simular un cuelgue del proceso; en producción la política sí reinicia ante caídas reales (salida distinta de cero, falta de memoria o reinicio del servidor).
- `/api/salud` tarda ~4 s en responder 503 con la base caída (el tiempo de espera de conexión de Prisma). Con `connect_timeout` menor en `DATABASE_URL` respondería antes; se deja anotado.
Pruebas nuevas: `src/common/filters/all-exceptions.filter.spec.ts` (11 casos).

### Ronda 10 — imágenes Docker ✅ (3 hallazgos corregidos)
Escaneo con Trivy (HIGH/CRITICAL con arreglo disponible) de las imágenes construidas:
| Imagen | Antes | Después | Qué se hizo |
|---|---|---|---|
| `corpia-api` | `perl-base` (Debian) + 5 paquetes del **npm incluido en la imagen de Node** | **limpia** | `apt-get upgrade` y se quitan npm/corepack/npx del runtime (la API solo ejecuta `node dist/main.js`) |
| `corpia-web` (nginx) | 11 paquetes de Alpine (`libcrypto3`, `libssl3` CRITICAL, `musl`, `zlib`…) | **limpia** | `apk upgrade` (y vuelta al usuario `nginx`) |
| `corpia-respaldo` | `gosu` con Go desactualizado (CRITICAL) | **limpia** | `apk upgrade` y se elimina `gosu` (no se usa: arranca como `postgres`) |
| `corpia-migrar` | perl-base + npm + `glob`/`tmp`/`picomatch` de dependencias de desarrollo | sin cambio | se acepta: corre unos segundos al desplegar, sin puertos ni acceso desde fuera |
| `postgres:17`, `caddy:2-alpine` | `gosu`/Go stdlib (upstream) | sin cambio | imágenes oficiales; se corrigen al reconstruir con `docker compose pull` |
- Verificado en ejecución: API como `node` (uid 1000), nginx como `nginx` (101), respaldo como `postgres` (70); API con sistema de archivos de solo lectura (`/app` no escribible, `/tmp` sí), `cap_drop: ALL`, `no-new-privileges`, límite de 640 MB; la base **sin puertos publicados**.
- Recomendación operativa: reconstruir **sin caché** (`docker compose build --no-cache --pull`; con caché, la capa de parches de `apk`/`apt` se reutiliza y no trae los de hoy) y `docker compose pull` una vez al mes y volver a pasar Trivy (`docker run aquasec/trivy image corpia-api`).

### Ronda 9 — frontend ✅ (4 hallazgos corregidos)
Navegador real contra el Docker (cuenta de prueba local): los 5 módulos (Resumen, Planificación, Riego automatizado, Estación climática, Usuarios) cargan sin errores de JavaScript, sin promesas rechazadas y sin respuestas HTTP fallidas; en 375 px de ancho ninguno desborda horizontalmente. Luego se **cortó la base** con la interfaz abierta:
| # | Hallazgo | Efecto | Corrección |
|---|---|---|---|
| 9.1 | Planificación: si fallaba la carga de las semanas, quedaba en «Cargando…» para siempre | sin salida para el usuario | mensaje «No se pudieron cargar las semanas.» + **Reintentar** (`errorCarga`/`recargar` en `usePlanesSemana`) |
| 9.2 | Programa diario: si fallaba la carga del día se mostraba una **tabla vacía editable**; guardarla habría **pisado el programa real con uno en blanco** | riesgo de pérdida de datos | no se muestra la tabla; mensaje + **Reintentar** |
| 9.3 | Al recargar la página con el servidor caído aparecía la pantalla de ingreso (como si la sesión hubiera expirado) | engañoso | pantalla «El servicio no está disponible por un momento» + **Reintentar** (distingue 401 de 5xx/sin red); al volver el servicio, Reintentar entra directo |
| 9.4 | Estación climática ignoraba los errores de carga (mostraba «—» como si no hubiera datos) | datos que parecen vacíos | aviso visible |
- Verificado: con el servicio de vuelta, Reintentar carga la grilla completa (1.372 celdas) sin recargar la página.
- Queda como observación: el 401 inicial de `/auth/me` aparece en la consola del navegador cuando no hay sesión (es la comprobación normal, no un fallo).
