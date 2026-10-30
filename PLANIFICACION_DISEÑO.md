# Planificación — diseño (plan automático + manual)

> Complemento de `ARQUITECTURA_FASE1.md`. Recoge lo conversado con hanss el
> 2026-08-30 y lo que se implementó en esa sesión. Fuente agronómica: hoja
> **"Programa riego Paltos LR"** del Excel `Registro Riegos - 2026.xlsx`.

## 1. Qué resuelve

La pestaña **Planificación** era una grilla semanal donde se escribían horas a
mano. Ahora además:

1. **Botón "Planificar automático"** — propone la grilla de la semana según el
   mes, la zona (Oriente / Poniente), el % de reposición de la plantilla, el
   riego largo y el ETo (histórico o estación).
2. **Plan automático + ajuste manual** — el operario corrige cualquier celda
   (calicata, sonda, lluvia no prevista). Lo manual **siempre gana** y el
   automático **pide confirmación antes de pisarlo**.
3. **Riego largo** marcado solo en el día que corresponde (`último + 15`),
   movible a mano.
4. **Doble clic en una celda → color + nota.** El color no tiene significado
   fijo: se lo da la persona. La nota aparece al pasar el cursor.
5. **Ayuda contextual** (las "Observaciones" del Excel) al pie de la pantalla,
   por mes y zona, **editable ahí mismo**.
6. **Editor de ETo histórico** — valores por mes y año, y qué años entran al
   promedio.

## 2. La hoja "Programa riego Paltos LR" — lo que se modeló

Tres tablas con la misma estructura, una por zona: **ORIENTE**, **CENTRO
"SOMBRA"**, **PONIENTE**. Columnas: estado fenológico · mes · **% reposición ET**
· **riegos largos** · **mm/riego ha** · **Et prom 2023-25** · **Etc** (= Et ×
%rep) · **nro riegos/mes** (= Etc / mm_riego) · **mm totales/ha** · observaciones.

| | ORIENTE | CENTRO | PONIENTE |
|---|---|---|---|
| Mayo–Agosto (receso) | idénticas: %rep 0.70, riego largo "siempre" | idem | idem |
| % reposición sep→abr | .75 .85 .90 1.0 1.05 .95 .90 .85 | .85 .90 1.0 1.05 1.10 1.0 .90 .85 | .85 .90 .95 1.0 1.05 .95 .90 .85 |
| mm/riego | 5.34 | 6.67 | 5.34 |
| riego largo (temporada) | x2 de 4 h | x2 de 5 h | x2 de 4 h |

**Decisión (Q1, 2026-08-30):** por ahora solo **Oriente / Poniente** (sufijo del
código de bloque `…O` / `…P`). La plantilla CENTRO existe en los datos pero no
se asigna a ningún bloque hasta tener la lista de bloques bajo malla.

**Tablas de ETo de la hoja:**
- `M3:X15` — ETo mensual de la estación 2016–2025. Columna "promedio" =
  `AVERAGE(2023, 2024, 2025)`.
- `T19:X31` — ETo diaria aproximada = ETo mensual ÷ 31. Fallback para el día.

**`73.68`** (columna "mm totales/ha" = `Etc × 73.68`): sin implementar. Hipótesis
`ARQUITECTURA_FASE1 §4.2`: es `SUMA(superficie_ha)` de un grupo, columna mal
rotulada. **Confirmar con quien armó el Excel** antes de tocar "mm totales".

## 3. Decisiones tomadas

| # | Tema | Decisión |
|---|---|---|
| Q1 | Zonas | Solo Oriente / Poniente por sufijo del código. CENTRO queda latente. |
| Q2 | Grano | Plan **semanal** (grilla día × bloque). Re-planificable en cualquier momento. El automático planifica la semana completa pero conserva los riegos ya registrados (dato real). |
| Q3 | mm por riego | **Valor por bloque** de BD (`pp_sistema × horas_normales`), el mismo que usa el cálculo de reposición. El 5.34 / 6.67 de la plantilla es solo referencia. |
| Q3 | Caudalímetro | Los m³ del caudalímetro van en tabla separada y se muestran **en mm** (`m³ / (ha × 10)`), en el Resumen, no en la grilla. |
| Q4 | ETo histórica | Se guarda **por año**; el promedio se calcula al leer. Default: **todos los años completos desde 2023**. Ajustable con casilleros por año. Cambiarlo no cuesta migración. |
| Q5 | Riego largo | Auto-marca el día `último + frecuencia` si cae en la semana, con las horas guardadas del bloque. Movible a mano. |
| Q6 | Colores | 4 colores (rojo / amarillo / azul / verde) + nota libre. Sin significado fijo. No entra en ningún cálculo. |
| Q7 | Ayuda contextual | Texto del Excel por mes × zona, al pie, editable inline. Aparte de las notas de celda. |
| Q8 | Sobrescritura | El automático **pide confirmación** antes de reemplazar celdas manuales o ya escritas. |
| — | Riego largo "x2 de 4hr" | Interpretado como **un día** de ~8 h (dos pulsos de 4). Si el agrónomo dice 2 días seguidos, se ajusta `plan-auto.logic.ts`. |

## 4. Modelo de datos

**Persistencia** (`PlanStore`, elegido en caliente):
- **Postgres** si hay conexión — tablas normalizadas (§4.1).
- si no, **JSON en `backend/.data/`** (o `localStorage` en el modo mock del
  frontend). El fallback hace que la app corra sin base.

### 4.1 Plan de la semana

La API entrega/recibe esta forma (clave `campo + lunes`):

```ts
{
  et0:     (number|null)[7],                      // teórico (histórico) — editable
  et0Real: (number|null)[7],                      // medido de verdad; null = "–" (sin dato)
  lluvia:  (number|null)[7],
  horas:  Record<bloqueId, (number|null)[7]>,     // horas por bloque/día
  origen: Record<bloqueId, ("auto"|"manual"|null)[7]>,  // null = riego real registrado
  riegoLargoDia: Record<bloqueId, number|null>,   // índice 0-6 del riego largo, o null
  config: { modo: "frecuencia"|"historico", frecuenciaDias: number },
  anotaciones: Record<`${bloqueId}|${dia}`, { color: Color|null, nota: string }>
}
```

**ET0 teórico vs. real [v6, 2026-09-04]:** la grilla muestra dos filas. `et0`
("ET0 teórico") sale siempre del ETo histórico (`etoRefDia`), nunca del dato
medido — es el mismo valor de siempre, solo re-etiquetado. `et0Real` ("ET0
real") es lo medido de verdad: hoy sale de `clima_diario` del Excel (mismo
criterio de "sin dato" que `climaDiario()`: `0` en la serie = sin dato, no un
0 real — por eso `||` y no `??`); en Fase 2 lo llenará WiseConn/DropControl,
mismo shape, sin tocar el resto del pipeline. Sin dato = `null` = "–" en
pantalla, editable a mano igual que las otras filas de clima. El cálculo de
reposición (%, "dem") usa `et0Real` cuando hay dato ese día, si no cae al
teórico — `etoEfectivo(teorico, real)` en `reposicion.ts`/`.logic.ts`, armado
en el call site antes de `calcularSemana` (que en sí no sabe de la distinción).
Para una semana ya guardada, `et0Real` es lo que quedó grabado — no se
recalcula solo; si no se tocó nunca, es `null` (incluso si el Excel ahora
tiene dato para esos días).

**En Postgres** ([v4] normalizado, no un blob):
- `plan_semana` — cabecera: `campo_id, lunes, modo, frecuencia_dias`, y `et0` /
  `et0_real` / `lluvia` como JSON (7 valores lun→dom, con nulls — se leen/
  escriben siempre con la cabecera). `et0_real` es nullable (columna añadida
  en v6, sin backfill — filas viejas quedan en null hasta que se toquen).
- `plan_bloque_dia` — **una fila por celda con contenido**: `plan_id, bloque_id,
  dia (0-6), horas, origen, riego_largo, color, nota`. `UNIQUE(plan_id,
  bloque_id, dia)`. Una celda vacía no existe.

`origen` es la pieza que hace posible "automático + manual": marca qué celdas
tocó la persona para preservarlas y avisar antes de pisarlas. `origen = null`
con valor = riego real registrado (hoy del Excel, luego del ICC) — se conserva.

### 4.2 ETo histórico — `EtoHistorico`

```ts
{
  anios: number[],            // todos los años con dato
  aniosPromedio: number[],    // cuáles entran al promedio (default: >= 2023)
  meses: { mes, mesNum, porAnio: Record<anio, number|null>, promedio: number|null }[]
}
```

`promedio` es **derivado** (`AVG` de los años en `aniosPromedio`), nunca se
guarda. Persistencia: `{ overrides: {"2024-09": 78.3, …}, aniosPromedio: [...] }`
sobre los valores base del Excel.

### 4.3 Ayuda contextual — `AyudaContextual[]`

`{ zona: "ORIENTE"|"PONIENTE", mes: 1..12, texto: string }`. Semilla: columna
"Observaciones" de la plantilla. Persistencia: overrides por `zona-mes`.

### 4.4 Caudalímetro — ya existe `caudalimetro_mensual`

`{ bloqueId, anio, mes, m3 }` → se expone también `mm = m3 / (superficieHa × 10)`.

## 5. Motor del plan automático

`frontend/src/lib/planAuto.ts` y `backend/src/planificacion/plan-auto.logic.ts`
(port, misma lógica — duplicación deliberada, como `reposicion.ts`).

Entrada por bloque: `mmPorRiego`, `horasNormales`, `pctReposicion(mes, zona)`,
ETo diario, fecha del último riego real antes de la semana, riego largo
(`{ ultimo, horas, frecuenciaDias }`).

Planifica **los 7 días** de la semana que se está viendo.

- **Modo frecuencia** (`cada N días`, N ∈ {1,2,3,4}): riego normal
  (`horasNormales`) cada N días. Base: el último riego real de la semana si lo
  hay, si no el ancla.
- **Modo histórico**: se camina día a día desde el ancla acumulando
  `etoDia × pctReposicion`; cuando el acumulado alcanza `mmPorRiego` se pone un
  riego y se arrastra el remanente. Es la lógica de `Programa riego Paltos LR`
  (`nro_riegos = Etc / mm_riego`) y de `referencia/python/planificacion.py`.
- **Ancla**: el último riego real anterior a la semana **+** el último riego
  planificado la semana anterior (así planificar semana tras semana encadena la
  frecuencia), con piso de 14 días atrás (si el registro está viejo no se
  "recupera" déficit acumulado).
- **Riego largo**: si `ultimo + frecuenciaDias` cae en la semana, se marca ese
  día y se pone la duración guardada del bloque (`horas`). `frecuenciaDias`
  (default 15) y `próximo` son editables a mano por bloque, cada uno por
  separado (ej. tras revisar la calicata, sin esperar al cálculo) —
  `GET`/`PUT /campos/:campoId/riego/largo`, tabla `riego_largo_override`
  (`campoId, bloqueId → proximo?, frecuenciaDias?`; sin fila, o con ambos en
  null, = se usa el calculado con ciclo de 15 días). El `PUT` es un **patch
  parcial**: la clave ausente en el body no toca ese campo, `null` explícito
  lo borra — así cambiar solo el ciclo no congela el `próximo` calculado que
  se veía en pantalla, sigue recalculándose (`último + nueva frecuencia`)
  hasta que se fije una fecha a mano. El override gana sobre `ultimo +
  frecuenciaDias` en todos lados: ficha del bloque, marcador `RL` de la
  grilla y el motor automático. Se edita desde el popover de "editar bloque"
  (clic en el código), sección "RIEGO LARGO" — **separada y con su propio
  botón "guardar riego largo"**, nunca comparte guardado con la sección
  "PROGRAMACIÓN DE HORAS" de abajo (ver `hooks/useRiegoLargo.ts` vs.
  `hooks/usePlanesSemana.ts` — son dos hooks distintos a propósito, ninguno
  toca el estado del otro). `ultimo` nunca se edita a mano — es el último
  riego real.
- **Riegos ya registrados** (celda con valor y `origen = null` — dato real de
  terreno / ICC): se conservan, no se tocan. En el modo histórico cuentan como
  riego (resetean el acumulado).
- **Conflictos**: solo los días con `origen = "manual"` (editados a mano) que la
  propuesta cambiaría. El frontend muestra el diálogo (§Q8: reemplazar todo /
  conservar manuales / cancelar) antes de aplicar.

## 6. Endpoints

Bajo `/campos/:campoId/planificacion` (guard `CampoAccessGuard`, hoy pasa todo).

| Método | Ruta | Qué hace |
|---|---|---|
| `GET` | `/semana?lunes=` | Plan completo (clima, horas, origen, riego largo, config, anotaciones) fusionado con el punto de partida del sistema. |
| `PUT` | `/semana` | Guarda el plan de la semana. |
| `POST` | `/semana/auto` | Body `{ lunes, modo, frecuenciaDias?, desde?, hasta?, bloques?, horasActuales?, origenActual? }` → `{ horas, origen, riegoLargoDia, conflictos: [{bloqueId, dia}] }`. `desde`/`hasta` acotan a un rango de fechas; `bloques` (códigos) a un subconjunto — usados sobre todo en modo frecuencia. No persiste. |
| `PUT` | `/anotaciones` | `{ lunes, anotaciones: [{bloqueId, dia, color, nota}] }`. |
| `GET`/`PUT` | `/eto-historico` | Matriz mes × año + `aniosPromedio`. |
| `GET`/`PUT` | `/ayuda?mes=` | `{ zona, mes, texto }`. |
| `GET` | `/caudalimetro?anio=` | `[{ bloqueId, mes, m3, mm }]`. |

El contrato vive en `backend/src/contracts/index.ts` y `frontend/src/api/types.ts`
(mismas formas). En modo mock el frontend implementa todo contra `localStorage`.

## 7. Pantalla

- **Barra superior:** navegación (mueve la primera semana visible) + selector
  **1 / 2 / 3 / 4 semanas** + **"Planificar automático"** + **"ETo histórico"**
  (editor mes × año + casilleros de años).
- **Varias semanas a la vez — hacia el lado:** una sola grilla continua; la
  línea de tiempo se extiende a la derecha, semana tras semana. Cada semana trae
  su rótulo (`Semana N · fechas · rep% · horas`), sus 7 columnas de día y su
  columna de **reposición** por bloque; separador vertical entre semanas.
  "Generar" corre para todas las semanas visibles.
- **Scroll:** el contenedor tiene alto acotado (`maxHeight: calc(100vh - 210px)`,
  `overflow: auto`) → la barra horizontal queda siempre a la vista, no al final
  de una tabla de 2000 px. La cabecera (semanas + días + ET0 + lluvia) es
  `<thead position: sticky>` y la columna de bloque `sticky left` — nada se corta
  al scrollear en ninguna dirección. La vista usa el ancho completo
  (`Shell ancho="completo"`).
- **Popover "Planificar automático":**
  - **histórico**: solo el modo + "generar".
  - **frecuencia fija**: `cada N días` + **desde / hasta** (fechas) + **lista de
    bloques** por sector (chip por bloque, toggle por sector, "todos"). Genera
    solo esos bloques en ese rango.
  - **"eliminar planificado"** [v6, 2026-09-04], junto al cuadro de bloques:
    borra `origen "auto"/"manual"` (horas, anotaciones, marcador de riego largo)
    en el rango `desde–hasta` para los bloques seleccionados (vacío = todos) —
    mismo alcance que "generar", nunca sale de las semanas visibles. **Nunca
    toca un riego real registrado** (`origen = null` + valor). Pide confirmación
    inline antes de ejecutar. Pasa por `actualizar()` como cualquier edición
    (una por semana), así que Ctrl+Z lo deshace igual que el resto — semana por
    semana. Motivo: limpiar de una un plan automático mal generado que abarca
    varias semanas, sin ir semana por semana con "vaciar la semana" (menú `⋯`).
- **Ediciones rápidas (sin chrome nuevo):**
  - **click en el código de bloque** → popover: ficha (último / próximo riego
    largo) + *regar este bloque cada N días* o *días fijos (L M M J V S D)* a Xh,
    aplicado a todas las semanas visibles. No pisa riegos registrados.
  - **click en el encabezado de un día** → *todos los bloques a Xh* / *vaciar el
    día* (esa semana).
  - **menú `⋯` por semana** → copiar de la anterior · exportar a CSV · repetir en
    las siguientes N · **vaciar la semana**.
  - **Ctrl+Z** deshace en la última semana editada.
- **Grilla:** doble clic en celda → popover color + nota. `RL` junto al código
  cuando el riego largo cae en una semana visible; punto de color junto al
  código si la reposición queda bajo (rojo) o sobre (azul) la meta en todas las
  semanas visibles. `origen` automático en itálica.
- **Fila `Σ día`** al pie de la grilla: horas totales por día de cada semana
  (tooltip con m³/h) — para balancear la carga y no planificar más de lo que la
  impulsión puede regar.
- **Filtro** en la barra: por sector · con riego largo · bajo/sobre meta.
- **La lluvia cuenta como reposición** (`mm_riego + mm_lluvia) / demanda`); se
  muestra `<mm>↓` en la columna de reposición y el total en el rótulo de la
  semana.
- **Pie:** ayuda contextual del mes de la primera semana visible, por zona.

## 8. Esquema — limpieza [v4, 2026-08-31]

- `campos.codigo` (ej. `"la-redonda"`): identificador estable que usa la app. Se
  dejó de cruzar el campo por nombre.
- Se **eliminó `planificaciones`** (objetivo mensual por bloque) y el type
  `fuente_eto_planificacion`: nunca se poblaron. Si vuelve la necesidad de un
  objetivo mensual con trazabilidad de ETo → `plan_objetivo_mes`.
- `plan_semana` **normalizado** a `plan_semana` + `plan_bloque_dia` (§4.1).
- Índices de FK agregados: `usuarios_campos(campo_id)`,
  `caudalimetro_mensual(bloque_id, anio)`, `plan_bloque_dia(bloque_id, dia)`.

## 8b. Sector Clonal y control de heladas [2026-10-30]

- **Sector "Clonal"**: 4 bloques `Proyecto(B1)`…`Proyecto(B4)` (migración
  `20261030000000_bloques_clonal`). No son huerto de paltos: `orientacion` y
  `plantilla_riego_id` son NULL (la columna `orientacion` pasó a nullable), así que
  no tienen % de reposición mensual y **el plan automático no los toca** (`zonaDe(b)`
  = null; se planifican a mano). El `pp` (1,333 mm/h) sale de Q ÷ (ha × 10); las
  horas normales quedan sin dato — sin ellas no hay mm por riego, la grilla muestra
  «—» en vez de un % y no marca alertas. Se ven en planificación semanal y en el
  programa diario (columna «Clonal», dentro del automático como cualquier sector).
- **ICC**: «Bloque N RIEGO» es el riego de `Proyecto(BN)` (`aliasBloques` en
  `informe-icc/catalogo.ts`). Todo programa con «HELADA» o «CH» en el nombre es **control
  de heladas**: se activa solo, no es riego de un bloque y no entra a la planificación.
- **Control heladas**: `GET /campos/:id/riego/icc/heladas?desde&hasta` (ciclos `helada`
  de `icc_ciclo`). Se muestra en Riego automatizado (sección «Control heladas», debajo de
  «Cortes y caudal») y en el Resumen ejecutivo como sección propia (`SeccionHeladas`, orden
  15): panel, correo y PDF la dibujan solos.
- No se usan todavía los caudales de heladas de la planilla (Bloque N CH: 31, 24, 25 y
  32 L/s) para comparar contra lo medido.

## 8c. Programa diario: hora exacta y horas editables [2026-10-30]

- Son **24 turnos, uno por hora exacta** (`TURNOS_BASE`: 17:00, 18:00 … 16:00; la
  jornada va de las 17:00 a las 16:59, mismo corte del ICC) — antes eran fijos «y media»
  (17:30 … 16:30). A lo más un bloque por sector en cada turno, para todos los sectores
  (Clonal incluido); la meta de caudal (68-82 L/s) y las prioridades horarias del
  automático siguen igual, con la ventana ahora 08:00-16:00 (tarde hasta las 19:00).
- **La hora de cada turno se edita** en el propio programa del día (clic en la hora;
  se aplica al salir del campo o con Enter). Los turnos quedan siempre en orden de hora
  con sus bloques, y dos turnos no pueden tener la misma hora. La cantidad sigue siendo
  24 (no se agregan ni quitan turnos).
- **Persistencia**: `programa_diario_turno.hora_inicio` ya existía (sin migración). Se
  guardan los turnos con bloques **o** con la hora distinta de la base; un turno sin hora
  en el pedido conserva la que ya tenía el día. Un día guardado antes del cambio (todas
  sus horas «y media») se sigue viendo con esas horas hasta que se editen.
- El automático (`POST .../programa-diario/auto`) recibe `horas` opcional (las del día
  en pantalla) y prioriza según ellas. Reglas puras en `programa-diario.logic.ts`
  (`horasDelDia`, `armarTurnos`, `ordenarPorHora`) con port en
  `frontend/src/lib/programaDiario.ts`.

## 9. Pendiente de confirmar (no bloquea)

1. **"x2 de 4hr"** del riego largo — ¿un día de ~8 h o dos días seguidos?
2. **Bloques CENTRO** — lista o criterio, para activar la tercera plantilla.
3. **`73.68`** — confirmar que es `SUMA(superficie_ha)` de las cuentas Oriente.
4. **Ventana de años del promedio** — default "desde 2023"; ajustar cuando se
   quiera desde la UI.
