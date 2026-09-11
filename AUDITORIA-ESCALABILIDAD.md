# Auditoría de escalabilidad — CorpIA

Auditoría de código completa (no teórica — cada hallazgo se verificó contra
el archivo real). Fase 1: **1 campo (La Redonda), 280 bloques, sin login
exigido, sin usuarios externos**.

Fecha: 2026-09-11. Última pasada: reparación grande del backend (DTOs,
auth, concurrencia, tests) — ver sección "✅ Ya arreglado" al final, es la
más reciente y la más grande.

---

## Veredicto

Para 1 fundo y 280 bloques, el código es funcional y está bien modulado.
Hay 4 decisiones de raíz que, si no se arreglan, hacen que agregar el
**segundo campo** duplique el código en vez de escalarlo:

1. **No hay una fuente de verdad única.** Conviven 4: JSON del Excel
   (copiado en 3 lugares), `readFileSync` en el backend (`campos`, `clima`,
   `riego`, `plantillas` — todo excepto `plan-semana` y `programa-diario`),
   localStorage del navegador (solo modo mock) y Postgres/`.data/`. Sigue
   así — es la decisión de diseño más grande pendiente, no un parche.
2. **Postgres tiene el modelo de usuarios pero `campos`/`clima`/`riego`
   siguen sin Prisma.** `CamposRepository` lee del Excel con un `TODO
   Fase 2` explícito.
3. **La BD real no nace del `.sql`.** `schema.prisma` es la fuente de
   verdad ahora vía migraciones versionadas (ver abajo) — el `.sql` de
   referencia (`schema_planificacion_riego.sql`) sigue sin regenerarse
   desde ahí; queda como documentación, no como algo que se aplique.
4. **4 pares de lógica agronómica duplicada** front/back
   (`plan-auto.logic.ts`↔`planAuto.ts`, `programa-diario.logic.ts`↔`programaDiario.ts`,
   `reposicion.logic.ts`↔`reposicion.ts`, `mappers.ts`↔`mock.ts`) —
   deliberado y documentado, ahora con tests que cubren las 3 primeras del
   lado backend.

---

## ✅ Ya arreglado

### Pasada grande (2026-09-11, reparación de backend completa)

Fases 1-9 de un encargo de reparación integral. Resumen — el detalle
completo (archivos, decisiones, comandos, riesgos) quedó en el mensaje de
esa sesión, no repetido acá para no duplicar:

- **Compilación**: `typecheck`/`build` limpios; `horasDisponiblesPorSector`
  confirmado correcto extremo a extremo (ya lo estaba).
- **DTOs runtime en TODOS los cuerpos y queries de escritura** —
  `class-validator`/`class-transformer`, `ValidationPipe` con
  `forbidNonWhitelisted`. Verificado contra el frontend real: mismos
  nombres de campo, cero riesgo de romper requests existentes.
- **Auth completa construida** (login bcrypt, JWT, roles admin/jefe/operador
  vía `usuarios_campos`) — **NO exigida** en rutas existentes por defecto
  (`AUTH_ENFORCE=false`); se activa con esa variable cuando el frontend
  tenga pantalla de login. `POST /auth/login`, `GET /auth/me` ya funcionan.
- **Cross-tenant cerrado en 2 capas**: `CampoAccessGuard` ahora 404 si el
  campo no existe (antes dejaba pasar cualquier `campoId`); se sacó el
  `findFirst()` de respaldo de los 2 stores de Postgres.
- **IDs inválidos ya no se descartan en silencio** — bloques que no
  pertenecen al campo en plan-semana, programa-diario y riego-largo ahora
  responden 400/404 explícito, verificado con tests.
- **Concurrencia**: escritura de archivo atómica (temp + rename);
  bloqueo optimista opcional (`siVersion`/`actualizadoEn`) en plan-semana y
  programa-diario contra Postgres — aditivo, el frontend actual no lo usa
  todavía y sigue funcionando igual.
- **`db:setup` ya no usa `--force-reset`** — migraciones versionadas
  (`prisma/migrations/`), `db:reset` es un comando aparte y explícito.
  `seed.ts` es idempotente (`upsert` del campo) y ya no borra
  `plan_semana`/`programa_diario`/`usuarios_campos` al reimportar el Excel.
- **Filtro global de errores** — nunca más SQL/stack/secretos al cliente;
  Prisma mapeado a 404/409/400 según el código de error.
- **Fechas centralizadas** (`lib/fecha.ts`) — `isoHoy()`/`hoy()` en hora
  local (antes UTC, se adelantaba un día en la tarde/noche en Chile);
  validación real de fechas imposibles.
- **72 tests nuevos**, los 3 motores puros con cobertura real (incluye
  regresión del bug de reposición y del fin de semana).

### Pasadas anteriores (mismo día)

| Qué era | Nota |
|---|---|
| M14 — `isoHoy()` en UTC | Ya cubierto arriba (fecha local) |
| M1 — cross-tenant por `findFirst()` | Ya cubierto arriba |
| M9/M10/M11 — guardados sin try/catch/finally | Arreglado (frontend) |
| M8 — Ctrl+Z perdido por el debounce de guardado | Arreglado (frontend) |
| M13 — CSV sin escape | Arreglado (frontend) |
| M2 — `nota` de programa diario | Documentado en código; sigue pendiente la migración real de esa columna en la BD existente si ya tenía datos con `db push` viejo |

---

## 🔜 Antes de agregar el segundo campo

- **Migrar `CamposRepository`/`clima`/`riego`/`plantillas` de JSON a
  Prisma.** Es la decisión de diseño grande que queda — redactar en
  `PLANIFICACION_DISEÑO.md` antes de tocar código, no parchear a ciegas.
- **Tenancy compuesta en las FK**: `PlanBloqueDia`/`ProgramaDiarioBloque`
  no exigen que el bloque sea del mismo campo a nivel de constraint de BD
  (se valida en el servicio, que ya se arregló — pero un constraint en el
  schema sería la segunda capa correcta).
- **`prismaOk` se cachea** y no reintenta si Postgres se cae y vuelve
  (`plan-store.ts`, `programa-diario.store.ts`).
- **Paginación** en `GET riego/registro` — hoy devuelve todo el historial.

---

## 🚫 Fase 2 — explícitamente fuera de alcance todavía

- **Activar `AUTH_ENFORCE=true`** — la infraestructura ya está lista y
  probada, pero el frontend no tiene pantalla de login. Actívalo recién
  cuando esa pantalla exista (y cambia `JWT_SECRET` del placeholder antes —
  el servidor se niega a arrancar si no lo haces).
- Rate limiting, helmet, `/api/v1`, Swagger, health endpoint, logging
  estructurado con requestId completo (el filtro de errores ya genera uno,
  falta propagarlo a TODO el logging, no solo a los errores).
- Migrar `CamposRepository`/clima/riego a Prisma (ver arriba).

---

## 📋 Deuda técnica (real, tolerable, sin fecha)

- `GrillaSemanas.tsx` (frontend) ~1.950 líneas.
- JSON del Excel copiado en 3 archivos.
- Datos reales del fundo commiteados en un repo privado — confirmar que
  siga privado.
- `docker-compose.yml` con password `dev` en texto plano — entorno local.

---

## Cómo usar este documento

"Sigamos con la auditoría" retoma la sección **🔜 Antes de agregar el
segundo campo** en orden. **🚫 Fase 2** se abre solo con una razón
concreta (login real en el frontend, exposición fuera de la red local).
