# CorpIA — backend

NestJS 10 + Prisma + PostgreSQL. Esqueleto de Fase 1: la estructura completa,
compilando, con la lógica de planificación real y las integraciones externas
como andamiaje documentado.

```bash
npm install
cp .env.example .env
npm run start:dev     # http://localhost:3000
npm run build
npm run typecheck
```

## Arranque con Docker

Desde `backend/`, con Docker Desktop iniciado:

```bash
docker compose up --build
```

La aplicación queda disponible en `http://localhost:8080` y la API directa en
`http://localhost:3000`. Dentro de Docker, el backend se conecta a PostgreSQL
usando el nombre del servicio `db`, no `localhost`. Las migraciones se aplican
al iniciar el contenedor de la API y el seed idempotente carga los datos de
referencia.

Para detener los servicios sin borrar la base:

```bash
docker compose down
```

El volumen `riego_data` conserva PostgreSQL. No uses `docker compose down -v`
si quieres mantener esos datos.

**No necesita Postgres para arrancar**: si no hay base, avisa y sigue sirviendo
los datos del Excel (`prisma/seed-data.json`). La planificación (planes de
semana, ETo histórico, ayuda contextual) se guarda en `.data/` como JSON.

## Base de datos

**Postgres ya instalado (nativo, no Docker):** poné tu contraseña en `.env` y
corré un solo comando.

```bash
# 1. editar backend/.env  →  DATABASE_URL="postgresql://postgres:TU_CLAVE@localhost:5432/riego"
#    (puerto 5432 = PostgreSQL 17,  5433 = PostgreSQL 18;  la base 'riego' se crea sola)
npm run db:setup     # aplica el esquema + genera el cliente + siembra La Redonda
npm run start:dev
```

Con la base lista, la planificación pasa a guardarse en Postgres
(`plan_semana` + `plan_bloque_dia`, `programa_diario*`,
`eto_historico_anual` + `eto_plan_config`, `ayuda_contextual`); el resto
sigue saliendo del Excel hasta la Fase 2.

`prisma/schema.prisma` y `../schema_planificacion_riego.sql` están en sync a
mano. **`npm run db:setup` usa migraciones versionadas** (`prisma migrate
deploy`, `prisma/migrations/`) — aplica lo que falte y no toca lo que ya
existe; es seguro re-correrlo (el seed también es idempotente: hace `upsert`
del campo y solo reimporta tablas de referencia, nunca planes ni cuentas).
El `.sql` queda como referencia.

Si tu base ya tenía las tablas creadas con el flujo viejo (`prisma db push`,
sin historial de migraciones), la primera vez que corras `db:setup` vas a
necesitar decirle a Prisma que la migración inicial ya está aplicada:

```bash
npx prisma migrate resolve --applied 20260911000000_init
npm run db:setup
```

**Reset destructivo** (tira todo y empieza de cero — solo desarrollo, nunca
con datos que te importe conservar): `npm run db:reset`. Es un comando
aparte y explícito; `db:setup` nunca hace esto.

Ver **`../PLANIFICACION_DISEÑO.md`** para el diseño del módulo de planificación.

## Estructura

```
src/
├── contracts/       DTOs — coinciden con frontend/src/api/types.ts
├── datos/           DatosService: carga el Excel. Fuente TEMPORAL de Fase 1.
│   └── mappers.ts   ExcelData -> DTOs (port de frontend/src/api/mock.ts)
├── reposicion.logic.ts   Cálculo de reposición semanal — puro, = frontend/src/lib/reposicion.ts
├── planificacion/
│   ├── planificacion.service.ts
│   └── planificacion.controller.ts   GET /campos/:id/riego/semana, /resumen
├── campos/          Controller → Service → Repository (el patrón, completo)
│                    GET /campos, /:id/bloques, /:id/plantillas, /:id/clima/eto-historico
├── riego/           GET /campos/:id/riego/{registro,mensual,largo}
├── clima/           GET /campos/:id/clima/diario
├── common/
│   ├── guards/campo-access.guard.ts   Aísla el multi-tenant (Fase 2 lo llena)
│   └── decorators/campo-id.decorator.ts
├── auth/            Login, sesión (cookie httpOnly), roles, cambio/recuperación de clave
├── usuarios/        Administración de usuarios (solo admin)
├── auditoria/       Bitácora + interceptor de escrituras
├── correo/          SMTP (nodemailer)
├── integraciones/
│   ├── wiseconn/    Stub. Todo lo que sabemos de la API, en el código.
│   └── icc-pro/     Stub. OAuth2 on-premise. Ver ARQUITECTURA §5.2.
└── prisma/          PrismaService (hoy solo lo usa el seed)
```

## Pasar de "datos del Excel" a "datos de la base"

Cada `*.repository.ts` (o el cuerpo de los `*.service.ts` que aún no tienen uno)
lee hoy de `DatosService`. Se reemplaza método por método por queries Prisma —
la firma y los DTOs no cambian, así que el frontend no se entera.

## Endpoints

| Método | Ruta | DTO |
|---|---|---|
| GET | `/campos` | `Campo[]` |
| GET | `/campos/:id/bloques` | `Bloque[]` |
| GET | `/campos/:id/plantillas` | `Plantilla[]` |
| GET | `/campos/:id/clima/eto-historico` | `EtoHistoricoMes[]` |
| GET | `/campos/:id/clima/diario?desde&hasta` | `ClimaDia[]` |
| GET | `/campos/:id/riego/semana?lunes=YYYY-MM-DD` | `SemanaDatos` (compat) |
| GET | `/campos/:id/resumen?mes` | `ResumenCampo` |
| GET | `/campos/:id/riego/registro?desde&hasta` | `RegistroDia[]` |
| GET | `/campos/:id/riego/mensual?anio` | `RegistroMes[]` |
| GET | `/campos/:id/riego/largo` | `RiegoLargoBloque[]` |
| GET | `/campos/:id/planificacion/semana?lunes=` | `PlanSemana` |
| PUT | `/campos/:id/planificacion/semana` | `PlanSemanaInput` → `PlanSemana` |
| POST | `/campos/:id/planificacion/semana/auto` | `AutoPlanRequest` (modo, frecuenciaDias?, desde?, hasta?, bloques?) → `AutoPlanResultado` |
| GET/PUT | `/campos/:id/planificacion/eto-historico` | `EtoHistorico` |
| GET/PUT | `/campos/:id/planificacion/ayuda?mes=` | `AyudaContextual[]` |
| GET | `/campos/:id/planificacion/caudalimetro?anio=` | `CaudalimetroMes[]` |
