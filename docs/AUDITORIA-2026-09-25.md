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
1. **Las lecturas de referencia no salen de Postgres.** Bloques, plantillas, ETo histórico, registro de riego y clima se leen de `prisma/seed-data.json` en memoria (`DatosService`). Postgres guarda lo que edita el usuario (planes, programas, overrides, usuarios, auditoría). Consecuencias: no se puede agregar un segundo campo ni editar un bloque sin tocar ese JSON, y el riego real que llegue de ICC PRO a `registro_riego` hoy solo se ve en «Cumplimiento del plan», no en la matriz de horas regadas. **Es el cambio estructural pendiente más importante** antes de sumar campos o integrar ICC PRO.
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

## 5. Antes de desplegar (checklist)

- [x] Base `riego` migrada (respaldo previo en `backups/`; la base existía sin historial de migraciones, se marcó `init` como aplicada tras verificar que la estructura coincidía, y se ensayó primero en una copia). Datos intactos: 32 semanas planificadas, 5.455 celdas, 2 programas diarios, 5.112 registros de riego.
- [x] Admin `hanssandovalb@gmail.com` creado (clave inicial `Corpia123`).
- [ ] `JWT_SECRET` random en producción; HTTPS delante; `COOKIE_SECURE=true`.
- [ ] SMTP configurado (`SMTP_*`, `APP_URL`) para recuperación y bienvenida.
- [ ] Respaldo diario de Postgres.
- [x] Prueba de carga (sección 4).
