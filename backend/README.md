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
(`plan_semana` + `plan_bloque_dia`, `eto_historico_anual` + `eto_plan_config`,
`ayuda_contextual`); el resto sigue saliendo del Excel hasta la Fase 2.

`prisma/schema.prisma` y `../schema_planificacion_riego.sql` están en sync a
mano. `npm run db:setup` usa `prisma db push --force-reset` — **recrea las
tablas**: en Fase 1 todos los datos salen del seed o se regeneran desde la app,
así que re-correrlo es seguro. El `.sql` queda como referencia.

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
├── auth/            Vacío — Fase 2 (login, JWT, roles admin/jefe/operador)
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
