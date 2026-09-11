# Arquitectura — Sistema de Planificación y Riego (Fase 1)

> **Versión 2 — 2026-08-28** (decisiones de arranque cerradas 2026-08-29).
> Reescrita después de revisar el trabajo previo (`riegos-icc`, `riegos-corpora`,
> `agro-plataforma`), el cliente de WiseConn ya construido y verificado contra el
> swagger real, la documentación de la API REST de ICC PRO y el Excel fuente
> `Registro Riegos - 2026.xlsx`. Los puntos marcados **[v2]** cambian respecto de
> la primera versión.
>
> **Decisiones tomadas (2026-08-29):** frontend parte limpio desde el mockup
> (no se extiende `agro-plataforma`); backend NestJS + TypeScript portando la
> lógica de `riegos-corpora`; seed solo de La Redonda; los insumos están copiados
> en [`referencia/`](./referencia/). Lo que queda por decidir está en la
> **[§8](#8-decisiones)** y es todo de Fase 2 salvo dos ítems menores.
>
> **Construido (2026-08-30):** [`frontend/`](./frontend/) completo (4 módulos,
> React+Vite+TS, datos del Excel) y [`backend/`](./backend/) (NestJS, sirve la
> API, esqueleto listo). Ver [`README.md`](./README.md). El resto de este
> documento describe el plan; lo hecho se marca ✅ en la [§9](#9-checklist-operativo-para-esta-fase).

---

## 0. Contexto del proyecto

Este sistema reemplaza un proceso que hoy varios fundos ("campos") hacen en
Excel: planificación de riego basada en ETo (evapotranspiración), % de
reposición según estado fenológico del cultivo, y registro diario de horas
de riego por sector. Se parte de un mockup de React ya construido
(`riego-dashboard.jsx`, ver [Anexo A](#anexo-a--insumos))
que define el lenguaje visual y la navegación del producto. Ese mockup **no se
modifica de diseño** en esta fase — se reduce su alcance y se le agrega un
módulo nuevo.

Decisiones ya tomadas y que este documento da por firmes:

- **Web, no escritorio.** Multi-usuario, multi-campo. La parte de sincronización
  con WiseConn (nube) necesita un servidor corriendo siempre, así que no hay
  ahorro real en ir a escritorio para esa mitad. La sincronización con ICC PRO
  es un caso aparte porque el dato vive on-premise en cada fundo — ver
  **[§5.2](#52-icc-pro--api-rest-on-premise-oauth2)** y **[§8.3](#83-por-validar-antes-de-la-fase-2)**.
- **Todos los campos usan los mismos parámetros de planificación**, solo
  cambia cómo cada uno los ordena/visualiza. Por eso el modelo de datos usa
  una plantilla de riego compartible, no una tabla flexible tipo JSONB por
  campo.
- **[v2] Dos proveedores externos, no tres.** WiseConn y DropControl son el
  **mismo sistema** (misma empresa, misma API `api.wiseconn.com`, misma cuenta;
  "DropControl" es el nombre comercial del producto de WiseConn). El tercero,
  **ICC PRO**, es de otro fabricante (Mottech) y funciona de forma
  completamente distinta (API REST on-premise con OAuth2, no una API key).
  Ver **[§5](#5-integraciones-externas--cómo-funcionan-de-verdad)**.
- **Cada campo tiene su propia cuenta y credenciales** en WiseConn y en ICC PRO
  — no es una credencial global del sistema.
- **Habrá dos fuentes de ETo disponibles siempre en paralelo**: un valor
  histórico "normal" (cargado una sola vez) y el dato en vivo de WiseConn.
  El usuario elige cuál usar al planificar, no es una migración de una
  fuente a otra. **[v2] Ojo:** el ETo en vivo de WiseConn es un valor **por
  estación meteorológica (nivel campo), no por bloque** — solo algunas zonas
  exponen ETo; las zonas de cultivo exponen Etc. El toggle es "ETo de estación
  del campo" ↔ "ETo normal histórico", ambos a nivel campo.
- **Roles confirmados:** `admin`, `jefe` (solo visualización, incluye
  consolidados entre varios campos), `operador` (registro diario) — la
  nomenclatura del `.sql` (decidido 2026-08-29).

### 0.1 [v2] Trabajo previo y por qué importa

No se parte de cero. Hay ~3 años de análisis y código ya escrito y probado
sobre este mismo dominio. **Antes de reimplementar cualquier lógica de negocio,
revisar el equivalente** — está todo copiado en [`referencia/`](./referencia/)
(ver su `README.md`), procedente de los proyectos `riegos-corpora` /
`riegos-icc`:

| Insumo (`referencia/`) | Qué tiene que sirve acá | Estado (origen) |
|---|---|---|
| `python/planificacion.py` | Cálculo de aporte (mm), frecuencia y secuencia de próximos riegos caminando día a día por la demanda ETo del mes. Regla de redondeo del usuario. | 157 tests en verde, verificado contra archivos reales |
| `python/semanal.py` | % de reposición, detección de riego largo, contraste ICC↔WiseConn. | ídem |
| `python/wiseconn.py` | Cliente HTTP real de WiseConn/DropControl, verificado contra el swagger. IDs de medida deterministas. | ídem |
| `python/parser_eventos.py`, `pareador.py` | Parseo del `.xls` del ICC con las 9 trampas de formato, consolidación de re-anuncios, lógica de "Agua Restante". | Fase 2 |
| `TRASPASO-APP-RIEGOS.md §10` | Lista **"errores que no volver a cometer"** — verificados contra datos reales. | Leer antes de Fase 2 |
| `Registro Riegos - 2026.xlsx` | La fuente de verdad del proceso actual. Hojas `BD` (46 bloques + emisor), `Programa riego Paltos LR` (política mensual), `Registro Riegos` (bitácora), `Resumen mensual`. | Excel vivo, en uso |

`agro-plataforma` (Next.js + Prisma, `../../agro-plataforma/`) queda **fuera** —
solo como referencia de patrones (guard multi-tenant, forma de las API routes).

**Regla:** `planificacion.service.ts` (NestJS) debe ser un **port directo de
`referencia/python/planificacion.py`**, revisado lado a lado, con los mismos
casos de test portados. No reinventarlo. Lo mismo para el parseo del `.xls`
cuando llegue esa parte en Fase 2.

---

## 1. Alcance de esta fase (lo que Claude Code construye ahora)

### Incluido

1. **Frontend** con datos ficticios (mock, no conectado a un backend real
   todavía), con el nav reducido a 4 módulos:
   - Resumen
   - **Planificación** (módulo nuevo, no existe en el mockup actual)
   - Riego automatizado
   - Estación climática
2. **Esqueleto del backend**: estructura de carpetas, módulos, capas
   (Controller → Service → Repository) creados y compilando, aunque la
   lógica de negocio real y la conexión a APIs externas todavía no estén
   implementadas. **[v2]** Excepción: `planificacion.service.ts` sí lleva la
   lógica real desde el día 1, portada de `planificacion.py` (es pura, testeable
   sin base de datos y sin APIs — no hay razón para dejarla vacía).
3. **Base de datos**: el esquema ya diseñado (`schema_planificacion_riego.sql`,
   adjunto por separado) corriendo en Postgres local vía Docker, con
   datos semilla (seed) ficticios para poder probar el frontend contra
   datos reales de la base cuando corresponda conectar.

### Explícitamente fuera de alcance por ahora

No construir todavía, aunque se mencionen en este documento como contexto:

- Los módulos **Labores diarias, Aplicaciones, Electricidad, Rendimiento y
  Graficador libre** — se sacan del array `NAV` del frontend, pero el código
  de esos componentes puede quedar en el archivo sin usarse; no hay que
  borrarlo, solo dejar de renderizarlo en la navegación. **[v2]** Verificar que
  el build siga verde con esos componentes presentes pero no montados (imports
  de `recharts`/`lucide-react` que dejan de usarse, etc.).
- Autenticación funcional (login real, JWT emitido y validado). La
  estructura de tablas para esto ya existe; implementarla es Fase 2.
- Conexión real a WiseConn / ICC PRO. Se deja la carpeta y el
  contrato de servicio listos, pero sin llamadas HTTP reales todavía.
- Cifrado real de credenciales en producción (dejar el campo y el punto de
  cifrado marcado con un `TODO` explícito, no implementar el cifrado en
  sí en esta fase).

---

## 2. Frontend

### 2.1 Punto de partida — [decidido 2026-08-29: partir limpio desde el mockup]

Se parte de **`referencia/riego-dashboard.jsx`** — el mockup de diseño. Un solo
archivo de ~1850 líneas, estilos inline, con su propia data ficticia. Es la
referencia visual, pero no es un proyecto: hay que armarlo (Vite o Next),
extraer `T` / `Panel` / `KPI` / `CampoDataContext` a módulos, mover la data a
fixtures, agregar `recharts` + `lucide-react`.

`agro-plataforma` **no se extiende** — su esquema Prisma difiere bastante del
`.sql` de este proyecto (`Sonda`, `EstacionClima`, enums distintos), así que
"extenderlo" habría implicado reescribir su capa de datos igual. Queda solo como
referencia de patrones (guard de multi-tenencia, forma de las API routes).

### 2.2 Qué mantener tal cual del mockup

El archivo `riego-dashboard.jsx` es la base de diseño: paleta de
colores (`T`), tipografías, componentes `Panel`, `KPI`, el patrón de
`CampoDataContext`, y el selector de campo en el sidebar. Ninguno de estos
elementos se rediseña en esta fase.

**[v2] Bug conocido a corregir al portar:** en el header (`~línea 1819`) el
mockup hace `datosCampo.SECTORES.reduce((a, s) => a + s.hectareas, 0)`, pero los
objetos de sector usan `ha`, no `hectareas` → hoy renderiza `NaN ha`. Cambiar a
`s.ha`.

**[v2] Nota sobre `CampoDataContext`:** en el mockup filtra todo en el cliente
desde arrays globales. Ese patrón es **solo de presentación**. En el backend
real, todo filtro por campo va en el servidor (**[§3.4](#34-multi-tenencia-y-roles)**);
la carga de datos del frontend cambiará respecto del mockup.

### 2.3 Cambios al array `NAV`

Reducir de 9 a 4 entradas:

```js
const NAV = [
  { id: "resumen", label: "Resumen", icon: LayoutGrid },
  { id: "planificacion", label: "Planificación", icon: CalendarClock }, // nuevo
  { id: "riego", label: "Riego automatizado", icon: Gauge },
  { id: "clima", label: "Estación climática", icon: CloudSun },
];
```

(`CalendarClock` u otro ícono de `lucide-react` que transmita programación/calendario — a elección de quien implemente.)

### 2.4 Módulo Planificación — [v3] la planilla semanal

**[v3, 2026-08-30]** El módulo NO es una tabla de referencia mensual: es una
**planilla editable, semana a semana**, que reemplaza el uso combinado de las
hojas **`Registro Riegos`** (donde se escriben las horas por bloque/día) y
**`Resumen por semana`** (donde se lee el % de reposición). El objetivo textual
del usuario: *"que alguien que solo sabía planificar en el Excel pueda
planificar acá, más fácil"*.

**[v4, 2026-08-30]** Se agregó plan automático (por frecuencia o por histórico de
ETo) + ajuste manual con confirmación, riego largo auto-marcado, anotaciones
color+nota por celda, ayuda contextual editable (las "Observaciones" del Excel) y
editor de ETo histórico por año. Diseño y decisiones en
**[`PLANIFICACION_DISEÑO.md`](./PLANIFICACION_DISEÑO.md)**.

**Terminología:** unidad de riego = "bloque" (`6001P`); "sector" = los 3 primeros
dígitos (`600`, `625`…). Consistente en UI y código.

**Layout (`frontend/src/modules/planificacion/Planificacion.tsx`):**

- **Barra de semana**: `‹ Semana 35 · 24–30 ago ›`, botón `hoy`,
  `copiar semana anterior`. Navega semanas hacia adelante y atrás sin límite.
- **Dos filas editables** (lunes→domingo): **ET0** por día (pre-llenada con el
  promedio histórico mensual ÷ días del mes; el usuario la ajusta) y **Lluvia**
  por día (default 0).
- **Grilla**: una fila por bloque (46), agrupadas por sector con un
  encabezado que muestra la reposición promedio del sector. 7 celdas de hora
  editables por bloque. Navegación con flechas / Enter / Tab.
- **Columna de salida por bloque** (se recalcula sola): un medidor de
  **reposición** con la marca del 100%, el `%`, y `Nd · Xmm`.
- **Resumen del campo** al pie: reposición promedio, bloques regados, horas
  totales, demanda ETo, lluvia de la semana.
- **Riego largo**: un punto en el código del bloque solo cuando el próximo
  riego largo cae cerca de esta semana (rojo si ya toca, tierra si viene).

**El cálculo — replica exacta de `Resumen por semana` del Excel**
(`frontend/src/lib/reposicion.ts`, portado a `backend/src/reposicion.logic.ts`):

```
horas_semana   = suma de las 7 celdas de hora del bloque
dias_regados   = celdas con hora > 0
mm_por_riego   = BD col P = pp_sistema × horas_normales   (propiedad del bloque)
mm_recuperados = dias_regados × mm_por_riego
demanda        = promedio(ET0 de los 7 días) × 7
reposicion_%   = mm_recuperados × 100 / demanda
```

`mm_por_riego` sale de la hoja `BD` (2.667×2 = 5.333 para `6001P`; 1.778×2.5 =
4.444 para `6251O`; etc.) — **por bloque**, no un valor plano.

**Persistencia (Fase 1):** el plan de cada semana se guarda en el navegador
(`localStorage`, clave por campo + semana ISO), en silencio. Al abrir una
semana: si hay plan guardado se recupera; si no, se parte de lo que el sistema
tiene cargado para esas fechas (`GET /campos/:id/riego/semana?lunes=…`). En
Fase 2 se persiste en la tabla `planificaciones` / `registro_riego`.

**La hoja `Programa riego Paltos LR`** (estado fenológico, % reposición objetivo
por mes) es una **referencia agronómica**, no donde se planifica. Vive en el
endpoint `/plantillas` y se puede consultar; no encabeza la pantalla.

**ETo histórica**: va por detrás. Se usa solo para pre-llenar la fila ET0 y se
muestra completa en **Estación climática**, no en Planificación.

---

## 3. Backend

### 3.1 Stack

- **Node.js + TypeScript + NestJS** — decidido (2026-08-29). Mismo lenguaje que
  el frontend, y NestJS ya resuelve el patrón de módulos/capas por convención.
  El costo asumido: **la lógica de negocio ya está escrita y probada en Python**
  (`referencia/python/`), y hay que portarla a TypeScript en vez de importarla.
  `planificacion.py` son ~250 líneas puras; el port del parseo del `.xls`
  (Fase 2) es más grande. Portar = traducir + traer los tests, revisando lado a
  lado, sin "mejorar" de paso.
- **Prisma** como ORM/capa de acceso a datos. Encaja de forma nativa con
  NestJS+TypeScript (tipado automático a partir del esquema).
- **PostgreSQL 16**, corriendo local vía Docker Compose en esta fase;
  migrable después a un proveedor administrado (Railway, Render, Neon, RDS)
  sin cambiar código de la aplicación.

### 3.2 Patrón de capas

Monolito modular (no microservicios) — la escala actual no lo justifica.
Dentro de cada módulo de dominio: **Controller** (recibe HTTP) → **Service**
(lógica de negocio) → **Repository** (acceso a datos vía Prisma). Evita
mezclar SQL/Prisma con lógica de negocio en el mismo archivo.

### 3.3 Estructura de carpetas propuesta

```
backend/
├── src/
│   ├── main.ts
│   ├── app.module.ts
│   ├── common/
│   │   ├── guards/
│   │   │   └── campo-access.guard.ts      # filtra TODA query por campo_id del usuario autenticado
│   │   ├── decorators/
│   │   │   └── campo-id.decorator.ts
│   │   └── interceptors/
│   ├── auth/                              # estructura lista, login real es Fase 2
│   │   ├── auth.module.ts
│   │   ├── auth.controller.ts
│   │   ├── auth.service.ts
│   │   └── strategies/jwt.strategy.ts
│   ├── campos/
│   │   ├── campos.module.ts
│   │   ├── campos.controller.ts
│   │   ├── campos.service.ts
│   │   └── campos.repository.ts
│   ├── bloques/
│   │   └── ...                            # mismo patrón que campos/
│   ├── planificacion/
│   │   ├── planificacion.module.ts
│   │   ├── planificacion.controller.ts
│   │   ├── planificacion.service.ts       # PORT de referencia/python/planificacion.py
│   │   └── planificacion.repository.ts
│   ├── riego/
│   │   ├── riego.module.ts
│   │   ├── registro-riego.service.ts      # resumen diario
│   │   └── riego-eventos.service.ts       # apertura/cierre real, telemetría cruda
│   ├── clima/
│   │   ├── clima.module.ts
│   │   └── clima.service.ts               # clima_diario + eto_historico_mensual
│   ├── integraciones/
│   │   ├── integraciones.module.ts
│   │   ├── wiseconn/                      # [v2] WiseConn == DropControl, un solo cliente
│   │   │   ├── wiseconn.service.ts        # PORT de referencia/python/wiseconn.py
│   │   │   └── wiseconn.job.ts            # tarea programada (@nestjs/schedule), deshabilitada por ahora
│   │   └── icc-pro/
│   │       ├── icc-pro.service.ts         # OAuth2 (client_id/secret + user/pass), token 2h + refresh
│   │       ├── icc-pro.job.ts             # deshabilitada por ahora
│   │       └── icc-xls.service.ts         # [v2] fallback: parseo del .xls (PORT de referencia/python/parser_eventos.py + pareador.py)
│   └── prisma/
│       └── prisma.service.ts
├── prisma/
│   └── schema.prisma                      # generado con `prisma db pull` contra el SQL ya definido
├── docker-compose.yml
├── .env.example
└── package.json
```

**[v2]** Nota: se eliminó `integraciones/dropcontrol/` y `integraciones/wiseconn/`
como carpetas separadas — es un solo proveedor.

### 3.4 Multi-tenencia y roles (diseño para esta fase, implementación completa en Fase 2)

- Cada consulta debe filtrar por los `campo_id` a los que el usuario
  autenticado tiene acceso, vía la tabla `usuarios_campos`. **Este filtro va
  siempre en el backend — nunca confiar en un filtro hecho en el cliente.**
  Dejar el `campo-access.guard.ts` como estructura desde ya, aunque no haya
  login real todavía.
- Roles: `admin`, `jefe` (visualización y consolidados entre campos si el
  usuario está vinculado a más de uno), `operador` (registro diario).

### 3.5 Integraciones externas (estructura, sin conexión real aún)

- Cada campo tiene su propia fila en `integraciones_campo` por proveedor.
  **[v2]** La columna se llama `credenciales_cifradas` (`BYTEA`) y guarda un
  **JSON cifrado**, porque los dos proveedores no usan el mismo tipo de
  credencial (ver **[§5](#5-integraciones-externas--cómo-funcionan-de-verdad)**):
  - `wiseconn` → `{ "api_key": "..." }`
  - `icc_pro` → `{ "base_url", "client_id", "client_secret", "usuario", "password" }`
- **El cifrado ocurre en la capa de aplicación, no en la base de
  datos** — la columna es `BYTEA`, el `service` es responsable de
  cifrar/descifrar. En esta fase, dejar el punto de cifrado marcado con
  `TODO: implementar cifrado antes de guardar credenciales reales` y no probar
  con credenciales reales todavía.
- El job programado por campo (`wiseconn.job.ts`) hace upsert en
  `clima_diario` con `fuente = 'wiseconn'`, sin sobreescribir filas cuya
  fuente ya sea `'manual'`.

---

## 4. Base de datos

El esquema completo está en **`schema_planificacion_riego.sql`** (archivo
separado). Resumen de tablas:

| Tabla | Propósito |
|---|---|
| `campos` | Fundos/predios — la raíz del multi-tenant |
| `usuarios` / `usuarios_campos` | Usuarios y su rol por campo (admin/jefe/operador) |
| `integraciones_campo` | Credenciales cifradas por campo/proveedor externo |
| `plantillas_riego` / `plantilla_riego_meses` | La política de riego (% reposición por mes/estado fenológico), compartible entre bloques |
| `bloques` | Sectores de riego — ficha técnica + configuración de riego largo |
| `registro_riego` | Bitácora diaria (formato largo: una fila por bloque+día) |
| `riego_eventos` | Telemetría cruda: apertura/cierre real, caudal, m³ (fuente ICC PRO) |
| `clima_diario` | ETo/precipitación diaria, con `fuente` para trazabilidad |
| `eto_historico_mensual` | ETo "normal" por mes/campo, carga única |
| `caudalimetro_mensual` | m³ reales del caudalímetro, para conciliar contra lo teórico |
| `planificaciones` | La decisión concreta de plan por bloque/mes, con qué fuente de ETo se calculó |

**Paso técnico recomendado:** correr el `.sql` directo contra Postgres
primero (es la fuente de verdad, ya pensada con cuidado), y luego generar
el `schema.prisma` con `npx prisma db pull`.
**[v2]** Prisma introspecta de forma **parcial** las columnas
`GENERATED ... STORED`, los `CHECK` y las `VIEW` (`riego_eventos_mm`). Hay que
anotar a mano el `schema.prisma` generado y **el `.sql` sigue siendo la fuente
de verdad** — dejarlo dicho en un comentario al tope de `schema.prisma`.

### 4.1 [v2] Cambios aplicados al `.sql` en esta revisión

Ya están hechos en el archivo; se listan acá para que quede transparente:

1. `proveedor_integracion` pasó de `ENUM ('dropcontrol','wiseconn','icc_pro')` a
   `ENUM ('wiseconn','icc_pro')` — DropControl y WiseConn son el mismo sistema.
   Igual en `fuente_dato` (se sacó `'dropcontrol'`) y en
   `fuente_eto_planificacion` (`'dropcontrol'` → `'wiseconn'`).
2. `integraciones_campo.api_key_cifrada` → **`credenciales_cifradas`**, con
   comentario del JSON que guarda por proveedor (ICC PRO no usa API key).
3. `riego_eventos.duracion_horas` → **`duracion_reloj_horas`**, con comentario
   fuerte de que es tiempo de reloj y **no** horas regadas (el error puede ser
   de +1000%, ver `ESPECIFICACION-APP-RIEGOS §4.2`). Se agregó una columna
   `horas_regadas NUMERIC(6,2)` (nullable) para el dato real cuando se conoce
   (delta de `Agua Restante` / `WaterTime`) — antes no había dónde guardarlo a
   nivel evento.
4. Se agregó `actualizado_en TIMESTAMPTZ` a `plantillas_riego`,
   `plantilla_riego_meses`, `bloques`, `planificaciones` e `integraciones_campo`
   (y `creado_en` a `bloques`, que no lo tenía).
5. Comentarios nuevos en `clima_diario.eto` (ETo es de estación, nivel campo, no
   por bloque; normalizar coma/punto decimal al importar del Excel),
   `plantilla_riego_meses.mm_riego_base` (hoy 5.34 plano; decidir si es eso o
   `tasa_emisor × horas_nominales`), `eto_historico_mensual` (es la col
   "Et prom 2023-25") y `bloques` (dualidad frecuencia/duración del riego largo).

### 4.2 [v2] La constante `73.68` — qué encontramos

En la hoja `Programa riego Paltos LR`, la columna "mm totales/ha" tiene la
fórmula `= I·F·73.68`, donde `I = Etc/mm_riego` y `F = mm_riego`. `I·F` se
reduce a `Etc`, o sea la columna es **`Etc × 73.68`**. La suma anual × 10 da
~995 mm/año de lámina aplicada — cifra razonable para paltos en Chile central
**solo si `73.68` es el total de hectáreas plantadas del grupo de bloques
"cuentas Oriente"** y esa columna en realidad es "m³ para todo el sector"
(mal rotulada).

Si eso es correcto, **`73.68` no es una constante: es
`SUM(bloques.superficie_ha)` con un filtro**, y hay que derivarlo, nunca
codificarlo. El esquema ya tiene `bloques.superficie_ha`. **Confirmar con quien
armó el Excel** antes de implementar cualquier "mm totales" — ver
**[§8.2](#82-pendientes-menores-fase-1)**.

### 4.3 Datos semilla (seed) para esta fase

**Un solo campo: "La Redonda"** (decidido 2026-08-29 — es de donde hay datos
reales). El selector de campo del sidebar queda con una sola opción; no hace
falta el estado vacío del mockup (`EmptyCampoState`) en esta fase.

- **Campo:** La Redonda.
- **Bloques:** 2–3, con códigos y tasas de emisor reales de
  `referencia/config/unidades.json` — p. ej. `6001P` (2.66), `6002P` (1.99),
  `6252O` (2.22). Superficie, especie, variedad, año desde
  `referencia/Registro Riegos - 2026.xlsx` hoja `BD`.
- **Plantilla de riego:** una sola, compartida por los bloques, con los 12 meses
  de la tabla de [§2.4](#24-módulo-nuevo-planificación) tal cual (es data real
  de la hoja `Programa riego Paltos LR`).
- **ETo histórico mensual:** la columna `Et prom 2023-25` de esa misma hoja
  (rango ~37–153 mm).
- **`planificaciones`:** unas cuantas filas de ejemplo para 1–2 meses, con
  `fuente_eto = 'historico'`.

---

## 5. [v2] Integraciones externas — cómo funcionan de verdad

Esta sección es nueva. Reemplaza al párrafo vago de la v1 y es la base de las
decisiones de la [§8.3](#83-por-validar-antes-de-la-fase-2).

### 5.1 WiseConn / DropControl — una API de nube, una `api_key`

- Un solo sistema. `https://api.wiseconn.com`, header `api_key`. Límite 3 req/s,
  tope 180 días por consulta de datos, 6 MiB por respuesta.
- **Cliente ya construido y verificado:**
  `referencia/python/wiseconn.py`. Portarlo, no rehacerlo.
- IDs de medida deterministas por zona: `ETo = 6-{zona}-1`, `Etc = 6-{zona}-2`,
  tiempo de riego (min) = `5-{zona}-5`, volumen (m³) = `5-{zona}-6`.
- **⚠ "precipitation" en esta API es el agua aplicada por el riego, NO la
  lluvia.** La lluvia es un sensor real con id `1-{sensorId}` que hay que
  descubrir por fundo.
- Timestamps **sin la `Z`** y en la zona horaria del fundo.
- **Qué expone de verdad hoy (verificado 2026-08-07 para La Redonda, fundo
  2009):**
  - ETo y lluvia: **sí**, confiable. El ETo de la estación 21812 coincide con lo
    escrito a mano en la planilla con <0,005 mm de diferencia.
  - Datos de riego por zona: **no** para este fundo — no hay medidas `5-…` ni
    registros en `/realIrrigations`. El mapeo `zoneId → bloque` quedó listo para
    el día en que DropControl empiece a registrar riegos.
  - Solo **3 zonas de cultivo con sensores**, no los 46 bloques.
- **Conclusión:** WiseConn sirve para traer **ETo y lluvia** (reemplaza el
  ingreso a mano de esas dos filas). Para las **horas/mm regados por bloque**
  hoy no sirve; ese dato viene del ICC.

### 5.2 ICC PRO — API REST on-premise, OAuth2

De `ICC PRO REST API Web Service_5.2.pdf`:

- **Corre dentro del fundo.** URL base `http://<host-o-IP>/iccpro/…` — es un
  servidor web en una máquina Windows del predio, no un servicio de nube.
- Requiere: ICC 5.0.1+ instalado **con la opción "Web Site"**, una **licencia
  con "Web Server"**, un `client_id` + `client_secret` **que entrega Mottech**
  (el fabricante), y un usuario/clave de ICC PRO con autorización de control
  remoto.
- Auth: **OAuth2 password grant**. Token válido 2 h, con refresh token.
- Endpoints útiles: `/api/programs` (programas y estado), `/api/valves`,
  `/api/sensors/history`, y sobre todo **`/api/accumulation/valves`** que da
  `WaterVolume` (litros) y `WaterTime` (segundos) por válvula con resolución
  diaria — justo lo que necesitan `riego_eventos` / `registro_riego`.
- También hay `updateProgramsByDepth` (empujar mm/lámina al controlador) → deja
  la puerta abierta a control bidireccional en el futuro. Fuera de alcance ahora.

**El problema no es el formato, es la conectividad.** Para que un servidor en la
nube llegue al ICC PRO de cada fundo hace falta o bien exponer esa máquina a
internet (port-forward / VPN / túnel inverso), o bien correr un agente chico
**en el fundo** que empuje los datos a la nube. Esto es una decisión de
arquitectura, no un detalle — ver **[§8.3](#83-por-validar-antes-de-la-fase-2)**.

### 5.3 El informe `.xls` del ICC — sigue siendo el camino seguro

Independiente de la API, el ICC genera un informe `.xls` que hoy ya se parsea
(código en `referencia/python/`, 157 tests, en producción, con las 9 trampas
de formato resueltas). Para la Fase 2, **"sube el informe `.xls`" debería ser la
vía primaria de ingreso** de horas/mm regados, con la API de ICC PRO como
mejora donde la conectividad y la licencia lo permitan. `icc-xls.service.ts` en
la estructura de [§3.3](#33-estructura-de-carpetas-propuesta) es el port de esa
lógica.

---

## 6. Entorno local

`docker-compose.yml` mínimo:

```yaml
services:
  db:
    image: postgres:16
    environment:
      POSTGRES_PASSWORD: dev
      POSTGRES_DB: riego
    ports:
      - "5432:5432"
    volumes:
      - riego_data:/var/lib/postgresql/data
volumes:
  riego_data:
```

`.env.example`:

```
DATABASE_URL="postgresql://postgres:dev@localhost:5432/riego"
JWT_SECRET="cambiar-en-produccion"
ENCRYPTION_KEY="cambiar-en-produccion"
```

---

## 7. Riesgos y decisiones abiertas (no resolver ahora, pero no perder de vista)

- **[v2] La constante `73.68`** — hipótesis en [§4.2](#42-v2-la-constante-7368--qué-encontramos):
  es la suma de superficies de un grupo de bloques, no un número mágico.
  Confirmar antes de codificar cualquier "mm totales" en
  `planificacion.service.ts`.
- El histórico de ETo multi-año (2016–2025) que existía en el Excel original
  no se migra completo — solo se carga el "normal" (col `Et prom 2023-25`, un
  valor por mes). Si más adelante se necesita conservar la serie año a año, es
  una tabla adicional (`eto_historico_anual`), no un cambio al diseño actual.
- Roles `admin`/`jefe`/`operador` (los del `.sql`) son intencionalmente simples.
  Si los permisos se vuelven más finos, se reemplaza por una tabla de permisos
  propiamente tal — el esquema actual no lo bloquea. (`agro-plataforma` usaba
  otra nomenclatura pero ese proyecto ya no se usa como base — ver
  [§2.1](#21-punto-de-partida--decidido-2026-08-29-partir-limpio-desde-el-mockup).)
- **[v2] La Fase 2 depende de tres cosas que hoy no están validadas** y que se
  resuelven con llamadas / spikes de un día, no con código
  ([§8.3](#83-por-validar-antes-de-la-fase-2)):
  1. ¿Un servidor en la nube puede alcanzar el ICC PRO de un fundo concreto?
     ¿Tiene la licencia "Web Server"?
  2. ¿WiseConn expone datos de riego para los otros fundos, o solo ETo como en
     La Redonda?
  3. Conseguir el `client_id` / `client_secret` de Mottech para ICC PRO.
- **[v2] `riego_eventos.duracion_reloj_horas` no es horas regadas.** Que nadie la
  use como tal (ver comentario en el `.sql` y `referencia/ESPECIFICACION-APP-RIEGOS.md §4.2`).

---

## 8. Decisiones

### 8.1 Tomadas (2026-08-29)

| # | Decisión | Efecto |
|---|---|---|
| Frontend | Partir limpio desde `referencia/riego-dashboard.jsx`. `agro-plataforma` no se extiende. | [§2.1](#21-punto-de-partida--decidido-2026-08-29-partir-limpio-desde-el-mockup) |
| Backend | NestJS + TypeScript. La lógica Python (`referencia/python/`) se porta, no se importa. | [§3.1](#31-stack) |
| Seed | Un solo campo: La Redonda. Sin estado vacío. | [§4.3](#43-datos-semilla-seed-para-esta-fase) |
| Roles | `admin` / `jefe` / `operador` (los del `.sql`). | — |
| Insumos | Copiados a [`referencia/`](./referencia/). El repo es autocontenido. | [Anexo A](#anexo-a--insumos) |

### 8.2 Pendientes menores (Fase 1)

Afectan el módulo Planificación. Se puede arrancar con el criterio interino que
se indica y ajustar después; conviene confirmarlas con el equipo agrónomo
mientras se construye.

1. **Modelo de "riego largo".** La fuente tiene dos nociones: duración
   (`"x2 de 4hr"`) y frecuencia (`~15 días`). **Interino:** el esquema ya usa
   frecuencia (`riego_largo_frecuencia_dias`) + factor
   (`riego_largo_factor_duracion`); construir con eso.
   ([§2.4](#24-módulo-nuevo-planificación))
2. **`mm por riego`.** ¿Plano 5.34 por plantilla, editable por mes, o derivado
   de `tasa_emisor × horas_nominales` del bloque? **Interino:** el valor de la
   columna `mm/riego ha` del Excel (5.34), guardado en `plantilla_riego_meses`.
3. **La constante `73.68`.** Confirmar con quien armó el Excel. Hipótesis: es
   `SUM(superficie_ha)` de las cuentas Oriente, no un número mágico.
   **Interino:** no implementar ningún "mm totales del sector" hasta confirmar.
   ([§4.2](#42-v2-la-constante-7368--qué-encontramos))
4. **Confirmar** que no hay una cuenta "DropControl" separada de la de WiseConn
   — que es una sola integración (todo apunta a que sí).

### 8.3 Por validar antes de la Fase 2

Son llamadas / spikes de un día, no código. Ninguna bloquea la Fase 1.

1. **Conectividad ICC PRO.** ¿Un servidor en la nube puede alcanzar el ICC PRO
   de un fundo (port-forward / VPN / túnel), o hay que diseñar un agente
   on-premise por fundo? ¿El fundo tiene la licencia "Web Server"?
   ([§5.2](#52-icc-pro--api-rest-on-premise-oauth2))
2. **Datos de riego en WiseConn.** ¿Los expone para los otros fundos, o solo
   ETo + lluvia como en La Redonda? ([§5.1](#51-wiseconn--dropcontrol--una-api-de-nube-una-api_key))
3. **Credenciales de Mottech.** Conseguir `client_id` / `client_secret` para
   ICC PRO.

---

## 9. Checklist operativo para esta fase

- [x] Backend: estructura de carpetas de la [§3.3](#33-estructura-de-carpetas-propuesta),
      módulos compilando. `planificacion` con lógica real.
- [x] Portar `referencia/python/planificacion.py` → `planificacion.logic.ts`
      (`backend/src/planificacion/` y `frontend/src/lib/planificacion.ts`).
- [x] `docker-compose.yml` + `.env.example` listos ([`backend/`](./backend/)).
      *(Levantar Postgres es opcional en Fase 1 — el backend sirve el Excel sin base.)*
- [x] `schema.prisma` escrito a mano contra el `.sql`, con la nota de que el
      `.sql` manda y hay que regenerar con `prisma db pull`.
- [x] Seed de un solo campo (La Redonda): [`backend/prisma/seed.ts`](./backend/prisma/seed.ts).
- [x] Extracción del Excel → JSON reproducible:
      [`referencia/extraccion/extraer_excel.py`](./referencia/extraccion/extraer_excel.py).
- [x] Frontend: proyecto Vite + React + TS armado desde el mockup; `T`/`Panel`/`KPI`
      /contexto extraídos a módulos; data del Excel en `src/data`.
- [x] Frontend: `NAV` de 4 entradas.
- [x] Frontend: bug `s.hectareas` → `s.ha` corregido.
- [x] Frontend: módulo Planificación ([§2.4](#24-módulo-nuevo-planificación)) + Resumen +
      Riego automatizado + Estación climática, funcionando.
- [x] Capa `api/` que consume mock o backend con un flag (`VITE_USE_MOCK`);
      probado de punta a punta contra el backend real.
- [x] `TODO`s explícitos en cifrado de credenciales y en `integraciones/wiseconn`,
      `integraciones/icc-pro` — sin llamadas reales.
- [ ] Login real, conexión a WiseConn / ICC PRO, persistencia en Postgres → **Fase 2**.

---

## Anexo A — Insumos

Todo lo necesario está copiado en [`referencia/`](./referencia/) — el repo es
autocontenido. Ver `referencia/README.md` para qué es cada archivo y cómo se usa.

| Insumo | Ruta en el repo | Original |
|---|---|---|
| Esquema de datos | `./schema_planificacion_riego.sql` | — |
| Mockup de diseño | `./referencia/riego-dashboard.jsx` | `~/Downloads/` |
| Excel fuente | `./referencia/Registro Riegos - 2026.xlsx` | `../../Corpora/` |
| API REST de ICC PRO (PDF) | `./referencia/ICC-PRO-REST-API-5.2.pdf` | `~/Downloads/` |
| Análisis del informe ICC | `./referencia/ESPECIFICACION-APP-RIEGOS.md`, `TRASPASO-APP-RIEGOS.md` | `../../Corpora/` |
| Lógica de planificación (Python) | `./referencia/python/planificacion.py`, `semanal.py` | `../riegos-corpora/backend/procesamiento/` |
| Parseo del `.xls` del ICC (Python) | `./referencia/python/parser_eventos.py`, `pareador.py` | `../riegos-corpora/backend/` |
| Cliente WiseConn (Python) | `./referencia/python/wiseconn.py` | `../riegos-corpora/backend/integraciones/` |
| Config real de WiseConn / bloques | `./referencia/config/*.json` | `../riegos-corpora/backend/config/` |
| Base Next.js + Prisma (solo referencia de patrones) | — | `../../agro-plataforma/agro-plataforma/` |
