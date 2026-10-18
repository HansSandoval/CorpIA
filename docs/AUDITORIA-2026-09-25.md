# Auditoría CorpIA — 25-09-2026

Funcionamiento actual, solidez de la base de datos y capacidad para 300 usuarios/día con 50 simultáneos.

## 1. Funcionamiento

| Área | Estado |
|---|---|
| Compilación backend (`tsc`, `nest build`) y frontend (`tsc -b`) | OK |
| Pruebas automáticas backend | 96/96 OK (9 suites: motores de cálculo, permisos por rol, validación de entradas, auth) |
| Planificación, plan automático, riego largo, programa diario, riego automatizado, clima, resumen | Sin cambios de comportamiento; ahora exigen sesión y respetan el rol |
| Login, cambio obligatorio de clave, recuperación por correo, usuarios, bitácora | Nuevo — probado e2e (sin Postgres real) y visualmente (pantalla de login) |

## 2. Base de datos

### Lo que está bien
- Esquema normalizado: 22 tablas, todo cuelga de `campos` (multi-campo por diseño), claves UUID, `TIMESTAMPTZ` en todas las marcas de tiempo.
- Unicidad de negocio en la base (`campo+codigo` de bloque, `bloque+fecha` de registro, `campo+lunes` de plan, `programa+orden` de turno…), no solo en la app.
- Migraciones versionadas; schema de Prisma y migraciones coinciden.
- El plan semanal guarda celdas normalizadas (`plan_bloque_dia`, solo celdas con contenido) y los vectores de 7 valores del clima en JSONB — decisión correcta: se leen y escriben siempre juntos.

### Corregido hoy (migración `20260925100000_usuarios_roles_seguridad`)
- Rol global por usuario (`admin`, `general`, `admin_campo`, `auditor`); `usuarios_campos` pasa a ser «campos que edita un admin de campo». Los roles antiguos por campo se migran (admin→admin, operador→admin_campo, jefe→auditor).
- Seguridad de cuentas en la tabla: clave inicial pendiente, intentos fallidos, bloqueo, versión de sesión, último acceso, creado por.
- `tokens_recuperacion` (solo hash SHA-256 del token, un uso, vencimiento) y `auditoria` (bitácora solo-inserción, indexada por fecha y por usuario).
- `CHECK` en base: correo en minúsculas, nombre no vacío, intentos ≥ 0.
- `registro_riego` y `riego_eventos` pasan de `ON DELETE CASCADE` a `RESTRICT`: el historial de riego ya no puede desaparecer al borrar un bloque.
- 3 índices redundantes eliminados (duplicaban el índice que ya crea su `UNIQUE`).
- El seed ya no borra datos (antes borraba bloques en cada arranque de Docker y, por cascada, la planificación).

### Debilidades que quedan (por prioridad)
1. ~~Las lecturas de referencia no salen de Postgres.~~ **Resuelto el 26-09** (ver sección 6): toda lectura sale de Postgres.
2. Crecimiento de `auditoria`: con 50 usuarios guardando ~1 escritura/5 s en horario laboral son ~100 mil filas/mes. Soportable años con el índice por fecha, pero conviene una purga o partición por mes pasados 2 años.
3. Pool de conexiones: Prisma usa por defecto `núcleos×2+1` (9 en esta máquina). Para producción fijar `?connection_limit=20` en `DATABASE_URL`.
4. Respaldos: no hay ninguno configurado. Necesario antes de producción (`pg_dump` diario + retención 30 días, ver RNF10).
5. Credenciales de integraciones (`credenciales_cifradas`) aún sin cifrado implementado.

## 3. Seguridad (estado tras los cambios)

- Autenticación obligatoria en toda ruta de datos (antes: 23 de 26 endpoints abiertos por defecto).
- Sesión en cookie `httpOnly` + `SameSite=Strict` + `Secure` en HTTPS; header `X-CorpIA` obligatorio en escrituras (CSRF); `helmet`; CORS con credenciales solo al origen de la app.
- bcrypt costo 12, respuesta de login indistinguible exista o no el correo, bloqueo tras 5 fallos, límite por IP en login y recuperación.
- Cambio de clave, rol, campos o desactivación → invalida todas las sesiones del usuario al instante (versión de token).
- En producción la API no arranca sin `JWT_SECRET` real (≥ 32 caracteres); `docker-compose` exige `JWT_SECRET` y `POSTGRES_PASSWORD` (ya no hay clave `dev` por defecto).
- Límite global por IP: 3000 solicitudes/min por defecto (`RATE_LIMIT_POR_MINUTO`). **Ojo:** 50 personas de una misma oficina salen por una sola IP; con autoguardado activo pueden sumar ~1000–2000/min. Si se observan respuestas 429, subir el valor.

## 4. Capacidad (300 usuarios/día, 50 simultáneos)

Análisis del diseño:
- Cada solicitud autenticada hace 1 consulta a Postgres por clave primaria (validar sesión). Las lecturas de pantallas salen de memoria; los guardados del plan son una transacción (borrar + insertar celdas de una semana).
- 300 usuarios/día es carga baja; el riesgo real son los picos de 50 en paralelo y la ráfaga de logins (bcrypt es deliberadamente lento: ~250 ms de CPU por login).

### Prueba de carga (25-09-2026, Postgres 17 real)

Base aparte `riego_carga` (mismas migraciones y seed; `riego` no se tocó), API compilada en modo producción. **Todo en el mismo equipo de 4 núcleos**: API, Postgres, generador de carga y servidores de desarrollo compitiendo por la CPU, así que las cifras son conservadoras.

| Fase | Solicitudes | Ritmo | p50 | p90 | p99 | Máx | Errores |
|---|---|---|---|---|---|---|---|
| Ritmo real: 50 usuarios × 1 solicitud/s, 20 % guardados, 60 s | 3.003 | 50/s | 73 ms | 185 ms | 282 ms | 361 ms | 0 |
| Lectura, 50 conexiones sin pausa, 60 s | 17.926 | 299/s | 166 ms | 272 ms | 366 ms | 603 ms | 0 |
| Estrés: 50 conexiones sin pausa, 20 % guardados, 60 s | 14.328 | 239/s | 174 ms | 421 ms | 489 ms | 701 ms | 0 |

| Ráfaga de acceso | Resultado |
|---|---|
| 50 logins en el mismo instante | 0 errores; p50 3,3 s, p95 5,3 s; todos completos en 5,5 s |
| 50 cambios de clave en el mismo instante | 0 errores; p95 9,7 s |

Lectura de los resultados:
- **El uso real está holgado.** 50 personas a buen ritmo generan ~50 solicitudes/s y el servidor sostuvo ~240–300/s sin errores: unas 5 veces de margen. 300 usuarios al día no son un problema de volumen.
- **Postgres no es el cuello de botella**: terminó con 6 conexiones abiertas y sin errores. El límite es la CPU del proceso Node, que es uno solo. Si hiciera falta, se escala levantando más instancias de la API, porque no guardan estado.
- **Accesos simultáneos.** El login es lento a propósito: bcrypt con costo 12 tarda unos 250 ms de CPU por clave. Por eso 50 logins en el mismo segundo tardan ~5,5 s, 0,5 s por encima de la meta de 5 s del RNF02 en este equipo compartido. Un login aislado toma ~0,3 s. Si se quiere cumplir la meta en ráfaga: servidor dedicado con más núcleos, o bajar a costo 11 (la mitad del tiempo, sigue dentro de lo recomendado por OWASP).
- **Cambio de clave.** Se corrigió durante la prueba: hacía 3 operaciones bcrypt y ahora hace 2, y el p95 bajó de 17,6 s a 9,7 s. 50 cambios de clave simultáneos solo ocurrirían si se crean 50 cuentas y todas entran a la vez.
- Script reproducible: `cd backend && npm run build && npm run carga`. Resultados crudos en `docs/prueba-carga-resultados.json`.

## 6. Migración de lecturas a Postgres y prueba con volumen (26-09-2026)

### Qué cambió
- Toda lectura sale de Postgres (`FuentePostgres`): bloques, plantillas, ETo, ayuda, clima, registro diario/mensual, riego largo, caudalímetro. El JSON del Excel queda solo para el seed y para los tests (`FuenteExcel`).
- Migración `20260926000000`: `bloques.sector/orientacion/horas_normales` (con CHECK), `plantillas_riego.clave` (única por campo), `plantilla_riego_meses.riegos_largos`. El seed marca el último riego largo de cada bloque en `registro_riego.es_riego_largo`.
- Migración `20260926100000`: tabla `registro_riego_mes` (resumen mensual por bloque) **mantenida por trigger** sobre `registro_riego`; verificada exacta tras insert/update/delete. Totales mensuales, temporada e índice de meses la leen en vez de sumar días.
- Series de tiempo siempre por rango: sin fechas = temporada actual; más de 400 días → 400; la comparación plan vs. real admite hasta 3 meses. El frontend pide el registro mes a mes (índice `GET /riego/meses`) y el clima de los últimos 6 meses.
- Paridad verificada con `npx ts-node scripts/paridad-fuentes.ts`: Postgres devuelve exactamente lo mismo que el Excel en 46 bloques y 53 semanas. Dos diferencias deliberadas: el promedio de ETo usa los años elegidos en la app (2022–2025) y no los fijos del Excel; y el «acumulado de temporada» del Resumen suma la temporada mayo→abril del mes elegido (antes sumaba todo lo cargado).
- Las 4 migraciones se aplicaron a `riego` tras ensayarlas en una copia; datos intactos (32 semanas, 5.455 celdas, 2 programas, 5.112 registros).

### Prueba con volumen
Base aparte `riego_volumen` (`scripts/generar-volumen.sql`): 20 campos, 920 bloques, 10 temporadas.

| Tabla | Filas |
|---|---|
| registro_riego | 1,54 M |
| plan_bloque_dia | 1,50 M |
| programa_diario_bloque | 1,02 M |
| auditoria | 2,00 M |
| clima_diario | 76 mil |

El volumen destapó consultas que recorrían la tabla entera y se corrigieron:

| Consulta | Antes | Después | Arreglo |
|---|---|---|---|
| Último riego antes de una fecha (plan automático) | 346 ms | 0,6 ms | `LATERAL` por bloque sobre el índice (bloque, fecha) |
| Último riego largo por bloque | 143 ms | 0,7 ms | ídem |
| Índice de meses con riego | 283 ms | 10 ms | tabla resumen + lectura por clave |
| Totales mensuales | 106 ms | 2,8 ms | tabla resumen + casteo `::smallint` para usar la clave del caudalímetro |
| `GET /resumen` | 219 ms | 24 ms | caudalímetro solo de la temporada |
| `GET /planificacion/semana` | 17 ms | 11 ms | consultas en paralelo + ETo en caché (se invalida al editar) |

Carga con 50 usuarios sobre esa base:

| Fase | Ritmo | p50 | p90 | p99 | Errores |
|---|---|---|---|---|---|
| Ritmo real (50 × 1 solicitud/s, 20 % guardados, incluye plan automático) | 50/s | 98 ms | 251 ms | 482 ms | 0 |
| Lectura sin pausa, rotando los 20 campos | 163/s | 280 ms | 514 ms | 859 ms | 0 |
| Estrés sin pausa, 20 % guardados | 146/s | 284 ms | 577 ms | 752 ms | 0 |

Conclusión: con ~6 M de filas y 20 campos el uso real sigue dentro de la meta (p95 < 500 ms) y sin errores. La latencia ya no depende del tamaño del historial ni de cuántos campos haya, sino de la CPU del proceso Node. Si la meta se aprieta, el paso siguiente es levantar más instancias de la API.

## 5. Antes de desplegar (checklist)

- [x] Base `riego` migrada (respaldo previo en `backups/`; la base existía sin historial de migraciones, se marcó `init` como aplicada tras verificar que la estructura coincidía, y se ensayó primero en una copia). Datos intactos: 32 semanas planificadas, 5.455 celdas, 2 programas diarios, 5.112 registros de riego.
- [x] Admin `hanssandovalb@gmail.com` creado (entonces con clave inicial; desde 2026-10-16 ya no existe ninguna clave inicial: las cuentas nuevas eligen su contraseña con un enlace de un solo uso).
- [ ] `JWT_SECRET` random en producción; HTTPS delante; `COOKIE_SECURE=true`.
- [ ] SMTP configurado (`SMTP_*`, `APP_URL`) para recuperación y bienvenida.
- [ ] Respaldo diario de Postgres.
- [x] Prueba de carga (sección 4).
- [ ] `RIEGO_SIMULADO` apagado en producción (es el valor por defecto con `NODE_ENV=production`).
- [ ] Actualizar dependencias con avisos de seguridad que requieren versión mayor (sección 7).

## 7. Pruebas de seguridad adicionales (25-09-2026)

Suite `backend/test/seguridad.spec.ts` (42 pruebas) + sondeo al servidor en marcha:

| Ataque | Resultado |
|---|---|
| Rutas de datos sin sesión (13 rutas, incluidas las nuevas del resumen y tendencia) | 401 |
| Token firmado con otra clave / algoritmo `none` / vencido / versión revocada | 401 |
| Token en la URL (`?token=`, `?access_token=`) | no se acepta (401) |
| CSRF: envío de resumen o formulario de otro sitio sin el header de la app | 403 |
| Inyección SQL / rutas relativas en el campo | 404 sin detalles internos |
| Parámetros inválidos (`lunes`, `semanas`) y rangos enormes | 400 |
| Inyección de cabeceras en destinatarios (`\r\nBcc:`), listas y formatos raros | 400 |
| Campos de más en el cuerpo (`cc`, `asunto`, `passwordHash`, `tokenVersion`…) | 400 |
| Abuso del envío de correos | límite por IP (`RESUMEN_ENVIOS_10MIN`, 10 cada 10 min) → 429; cada envío queda en la bitácora |
| No admin creando usuarios o cambiando roles | 403 |
| Clave inicial pendiente intentando ver/enviar el resumen | 403 |
| Cuerpo gigante | 413 (**antes 500 — corregido** en el filtro de errores) |
| JSON mal formado | 400 con mensaje propio (**antes filtraba el mensaje interno del parser — corregido**) |
| Cabeceras | CSP, HSTS, `nosniff`, `frame-ancestors`, sin `X-Powered-By`; CORS no refleja orígenes desconocidos |

El riego simulado no puede guardarse: el tipo de `registro_riego.fuente` lo excluye en compilación.

**Dependencias (`npm audit`, solo producción)** — no se corrigen solas, requieren versión mayor y pruebas propias:
- `nodemailer` (alta): mitigado porque los destinatarios se validan como correo simple (sin nombres ni comillas) y no se usa `envelope`. Recomendado subir a la versión actual.
- `@nestjs/*` 10 → 12 (alta/moderada, vía `body-parser`, `multer`): no se usan subidas de archivos; límite de cuerpo activo. Planificar la actualización de Nest.
- `xlsx` en el frontend (alta, sin arreglo en npm): solo se usa para leer/exportar planillas propias; no abrir archivos de terceros con él. Evaluar reemplazo por `exceljs` (ya instalado).

## 8. Ajustes de persistencia y producción (09-10-2026)

| Hallazgo | Riesgo | Corrección |
|---|---|---|
| Planes, programa diario y riego real caían a archivos en `.data/` si no había base, y ese fallo quedaba fijo hasta reiniciar | En un contenedor, esos archivos se pierden al redesplegar: planes guardados sin aviso | `lib/persistencia.ts`: en producción no hay respaldo en archivo; sin base responde **503**. En desarrollo se reintenta la conexión en cada llamada. Pruebas en `persistencia.spec.ts`. |
| El guardado automático de planificación fallaba en silencio | Se veía "guardado" y no lo estaba | Los cambios no confirmados quedan pendientes, aviso con botón **Reintentar**, reintento cada 15 s y al volver la red, y aviso antes de cerrar la página con cambios sin guardar. |
| Un build de producción sin variables usaba datos locales del navegador | Planes guardados solo en el equipo de quien usa la app | Producción usa la API por defecto (`.env.production`); los datos locales requieren `VITE_USE_MOCK=true` explícito. |
| Un build sin variables apuntaba a `localhost:3000` | En cada navegador la app llamaba a su propio equipo | La API va por `/api` (mismo dominio, detrás de nginx) salvo en desarrollo. |
| Sin respaldos | Pérdida total ante un fallo del disco | `backend/scripts/respaldo-db.mjs`: `pg_dump` comprimido, verificado con `pg_restore --list`, retención 30 días. Probado: restaurado en una base temporal y los conteos coinciden con la base real. Falta programarlo (Programador de tareas o cron). |
| `docker-compose` usaba Postgres 16; el desarrollo usa 17 | Migraciones probadas en 17, desplegadas en otra versión | Compose a `postgres:17`. |
| Sin chequeo de salud | Un contenedor caído no se detecta | `GET /salud` (público, sin datos) y `HEALTHCHECK` en el Dockerfile. |

**Pendiente antes de producción** (ver sección 5): programar el respaldo diario, configurar SMTP, definir si se migran los datos reales o se parte limpio, y ocultar Riego/Resumen/Clima si la salida es solo planificación.
