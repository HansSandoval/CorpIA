# CorpIA — Planificación y Riego (Fase 1)

Sistema web que reemplaza el proceso en Excel de planificación de riego del
fundo **La Redonda** (paltos Hass): cuántos riegos necesita cada bloque al mes
según la evapotranspiración (ETo) y el estado del cultivo, y seguimiento de lo
que se riega de verdad.

> **Estado (Fase 1):** frontend completo con datos del Excel `Registro Riegos - 2026.xlsx`.
> Backend NestJS que sirve esos mismos datos por API. Sin login ni conexión a
> APIs externas todavía — eso es Fase 2. Ver [`ARQUITECTURA_FASE1.md`](ARQUITECTURA_FASE1.md).

---

## Estructura

```
CorpIA/
├── frontend/     React + Vite + TypeScript. Los 4 módulos, funcionando.
├── backend/      NestJS + Prisma. Sirve la API; el esqueleto listo para crecer.
├── referencia/   Insumos: el mockup, el Excel, la lógica en Python a portar, specs.
├── ARQUITECTURA_FASE1.md         El plan.
└── schema_planificacion_riego.sql  El esquema de la base (fuente de verdad).
```

## Cómo correrlo

Requiere **Node 20+**. (Para la base de datos: Docker.)

### Solo el frontend (no necesita nada más)

```bash
cd frontend
npm install
npm run dev            # http://localhost:5173
```

Arranca con datos ficticios locales (sacados del Excel). Los 4 módulos —
Resumen, Planificación, Riego automatizado, Estación climática — funcionan.

### Frontend + backend

```bash
# terminal 1
cd backend
npm install
cp .env.example .env
npm run start:dev      # http://localhost:3000

# terminal 2
cd frontend
npm install
cp .env.example .env.local     # y poner VITE_USE_MOCK=false
npm run dev
```

El backend sirve los mismos datos del Excel por REST. **No necesita Postgres**
para Fase 1 (avisa y sigue). Para la base real:

```bash
cd backend
npm run db:up                              # Postgres en Docker
psql "$DATABASE_URL" -f ../schema_planificacion_riego.sql   # o: npx prisma db push
npm run seed                               # puebla La Redonda desde el Excel
```

## Qué hace cada módulo

| Módulo | Qué hace |
|---|---|
| **Planificación** | La planilla de riego **semana a semana**. Se escriben las horas de cada bloque por día; la reposición de ETo se calcula sola, bloque por bloque, con la misma fórmula del Excel (`Registro Riegos` + `Resumen por semana`). El plan se guarda en el navegador. |
| **Resumen** | El campo de un vistazo: reposición del mes por bloque, acumulado de temporada, último riego largo. |
| **Riego automatizado** | El registro de lo que efectivamente se regó, por bloque y día (vista de lectura). |
| **Estación climática** | ETo diaria y su histórico mensual — consulta; la planificación usa lo que se escribe cada semana. |

## Conectar al backend

`frontend/src/api/` tiene una función por endpoint; hoy devuelven datos locales,
con `VITE_USE_MOCK=false` llaman al backend. Los módulos no cambian. El contrato
está en `frontend/src/api/types.ts` = `backend/src/contracts/index.ts`.

El backend tiene la lógica de reposición real (`backend/src/reposicion.logic.ts`,
misma que el frontend) y el esqueleto de las integraciones externas
(`src/integraciones/`) con lo que ya se sabe de cada API documentado en el
código — ver `ARQUITECTURA_FASE1.md §5` y `§8`.

## Actualizar los datos cuando cambie el Excel

```bash
cd referencia/extraccion
python extraer_excel.py "ruta/al/Registro Riegos - 2026.xlsx" excel-data.json
cp excel-data.json ../../frontend/src/data/excel-data.json
cp excel-data.json ../../backend/prisma/seed-data.json
```
