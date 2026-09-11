# CorpIA — frontend

React 18 + Vite + TypeScript. Sin router (navegación por estado, como el mockup),
sin librería de estado (Context, como el mockup). Estilos inline con los tokens
del mockup (`src/design/tokens.ts`).

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # tsc -b && vite build
npm run typecheck
```

## Cómo está armado

```
src/
├── design/          Tokens (T) y primitivas (Panel, KPI, Tag…) del mockup
├── data/            excel-data.json (foto del Excel) + carga tipada
├── api/             ← la capa que se conecta al backend
│   ├── types.ts       El contrato (DTOs). Debe coincidir con backend/src/contracts
│   ├── client.ts      fetch() + flag VITE_USE_MOCK
│   ├── mock.ts        Construye los DTOs desde src/data (lo que se usa hoy)
│   └── index.ts       api.campos(), api.planificacion()… — mock o http según el flag
├── lib/
│   ├── reposicion.ts   Cálculo de reposición semanal (misma fórmula que Resumen por semana)
│   ├── semana.ts       Semanas lunes→domingo, navegación
│   ├── planStore.ts    Persistencia del plan en localStorage
│   └── useAsync.ts     Hook de carga de datos
├── context/         Campo activo + bloques + plantillas
├── layout/          Sidebar (NAV de 4) + Shell (encabezado de página)
└── modules/
    ├── planificacion/   La planilla semanal editable (el módulo principal)
    ├── resumen/         Campo de un vistazo
    ├── riego/           Registro de lo regado
    └── clima/           ETo — consulta
```

## Conectar al backend

```bash
cp .env.example .env.local
# editar: VITE_USE_MOCK=false
```

Cada `api.*()` pasa a llamar `GET http://localhost:3000/campos/...`. Los módulos
no cambian. Si el backend devuelve una forma distinta a `api/types.ts`, ahí está
el bug — no en el frontend.

## Origen

Portado del mockup `../referencia/riego-dashboard.jsx` (que **no se modifica de
diseño**). Bug del mockup ya corregido acá: `s.hectareas` → `s.ha` en el
encabezado.
