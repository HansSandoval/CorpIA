# Fertilización en CorpIA — diseño [2026-11-13, solo entorno de prueba]

Estado: fase 1 construida en el banco de pruebas (ver §8). **Nada en producción ni en el backend.** Todo lo que se construya parte en el
banco de pruebas (`npm run dev -- --mode prueba`, modo simulado, sin base ni login) y recién después pasa a backend.

Fuentes: `Programa ferilizacion 2026-2027.xlsx` (libro maestro, 11 hojas), `202510-30.xlsx` (orden diaria, hoja DOSIS),
el documento «Fertilización La Redonda – Cómo funciona el proceso y oportunidades de mejora» y el informe del ICC
`RIEGOS SEP A OCTUBRE.xls`. Los libros se leyeron completos (978 aplicaciones registradas) y se cruzaron con la app.

## 1. La regla que ordena todo

**Toda fertilización es fertirriego: se aplica a través de un riego del bloque. Pero no todo riego fertiliza.**

Eso fija el modelo: el riego (bloque × día, ya existente en el plan, en el programa diario y en el ICC) es la entidad
base, y la **aplicación** es algo que *cuelga* de un riego: 0 a n productos por riego. Una aplicación no puede
existir sin un riego al que acompañe. Hoy esa relación vive solo en la cabeza del encargado: el libro guarda una
fecha suelta por aplicación y nadie la contrasta con el riego.

## 2. Lo que ya existe y se reutiliza

| Ya construido | Cómo lo usa fertilización |
|---|---|
| Bloques (ha, pp, horas normales → mm/riego, caudal) | El BD del libro (cuenta, ha, mm/riego, tope de potasio) deja de copiarse: ha y mm/riego ya están; falta la **cuenta contable** y el tope se calcula (2 kg × mm × ha) |
| Plan semanal (bloque × día, horas) | Marca qué riegos llevan fertilizante y qué producto: es el «N° de riegos del mes» hecho visible |
| Programa diario (turnos de hora exacta, ≤1 bloque por sector) | La orden del día sale de aquí: «08:00 · 6001P · sulfato 1 saco». El aplicador sabe cuándo preparar el estanque |
| Riego real del ICC (carga del informe) | Valida que el riego ocurrió; si se cortó o no corrió, la aplicación queda pendiente y pasa al riego siguiente |
| Resumen ejecutivo (secciones genéricas: panel, correo, PDF) | Sección «Fertilización»: programado vs aplicado, atrasos, por cuenta y producto |
| Exportadores xlsx/pdf del programa diario | La orden diaria se descarga en el mismo formato DOSIS que ya conocen |
| Usuarios, roles y auditoría | El responsable de cada aplicación es el usuario que la registra, no un nombre tipeado |

## 3. Qué muestra el cruce de los libros con la app

**Cuadra:** 249 aplicaciones tienen real y fecha dentro del periodo cubierto por el ICC (15-sep a 30-oct). **225
(90 %) caen en un día con riego del bloque** (214 el mismo día calendario, 3 en la misma jornada de las 17:00, 8 a ±1 día).
Es decir, la regla del punto 1 ya se cumple en terreno; la app puede exigirla.

**No cuadra — 24 aplicaciones sin ningún riego ese día ni ±1, todas en dos grupos:**
- **Sector 750 (13):** amonio, potasio y Novatec del 30-sep al 28-oct. El ICC **no trae ningún evento del 750 en
  octubre** (los 4 programas `7501o…7504o` no tienen ningún evento después del 30-sep). Fertirriego exige riego, así que o el 750 se
  siguió regando fuera del ICC o la exportación no lo incluye. **Esto contradice lo que dije antes («probablemente no se
  regó»): hay que confirmarlo en terreno antes de dar por buenos los datos de octubre.**
- **Clonal (11):** sulfato, potasio y Novatec del 20-sep al 25-oct, en días sin ciclo registrado de ese bloque.

**Datos maestros que se contradicen** (la app y el libro no dicen lo mismo, hay que decidir cuál manda):
- Hectáreas: 6002P es 2,3 en la app y 1,9 en el BD del libro; 6006P es 0,85 vs 1,25. La suma coincide (3,15), parece
  un intercambio. La hoja Novatec usa los valores de la app, el resto de las hojas usa los del BD.
- mm/riego: 41 de 46 coinciden con pp × horas normales; difieren 6002P, 6006P, 6251O, 6252O y 6752O.
- Cuentas contables: 17 bloques tienen en las hojas de producto una cuenta distinta a la del BD (pares O/P cruzados).
  Se confirmó leyendo las hojas Amonio, Potasio y Sulfato.

**Calidad del registro:** 5 fechas fuera de temporada (2009, 2029, 2626), 1 cantidad como texto (`13 lt`), responsables
escritos de 11 maneras (felipe, Felipe, Maecelino…), y 260 aplicaciones programadas de sep-oct sin real anotado.
Hectáreas de pedido: el libro usa 74 y 28 ha; las reales suman 73,68 y 27,29.

## 4. Modelo propuesto

- **Producto:** nombre, unidad de programa (kg/ha, L/ha, cc/ha), unidad de terreno (saco 25 kg, L, ml), densidad,
  aporte de nutrientes (N, K₂O, CaO, P₂O₅, MgO), regla de aplicación (tope kg/ha por mm, si se fracciona, solo en estanque).
- **Programa:** sector (adulto, clonal) × mes × producto → dosis/ha. Viene de la hoja PROGRAMA.
- **Bloque (ya existe) + cuenta contable.**
- **Aplicación:** bloque, producto, mes, n.º de riego, fecha del riego al que se asocia, cantidad programada, estado
  (programada · confirmada · aplicada · pendiente), cantidad real y unidad, usuario, nota. Se enlaza al riego (bloque × día).
- **Movimiento de stock:** lugar (Agustinos, La Redonda, caseta), producto, cantidad **numérica** + unidad, fecha, estado
  (inicial, ingreso, egreso, pedido, traslado), origen y destino. Reemplaza TRASLADOS.

Reglas que la app calcula en vez de anotarlas al pie de PROGRAMA: total del bloque = dosis × ha; potasio: riegos =
⌈total ÷ (2 × mm × ha)⌉; DMPP todo en un solo riego; amonio en el máximo de riegos del mes; calcio y magnesio nunca en
el mismo estanque que otro producto (aviso si coinciden bloque y día); redondeo a sacos cerrados y litros/ml medibles;
diferencia aplicado − programado arrastrada al riego o mes siguiente.

## 5. Cómo se conectan los Excel

1. **Importación inicial (una vez, con informe de validación).** BD → cuenta contable de cada bloque; PROGRAMA →
   programa; hojas de producto → aplicaciones con su real, fecha y responsable; TRASLADOS → movimientos. Al importar,
   el informe lista lo que hoy está mal (cuentas cruzadas, fechas imposibles, cantidades en texto, ha distintas) para
   que alguien decida, en vez de arrastrar los errores.
2. **Salida en el formato de siempre.** La orden diaria (CUENTA · BLOQUE · PRODUCTO · DOSIS · REAL · APLICADOR · FECHA)
   y el pedido mensual salen como Excel/PDF desde la app. La gente sigue recibiendo lo mismo mientras se acostumbra.
3. **La app es la fuente; el Excel es una vista.** No se propone sincronización en ambos sentidos: dos fuentes que se
   editan a mano son justamente el origen de los 7 errores del documento.

## 6. Fases (cada una se construye y se prueba en el banco de pruebas antes de tocar backend)

| Fase | Qué se puede hacer al terminar |
|---|---|
| 1. Programa y orden del día | Productos y programa cargados; reparto automático por bloque; marca de fertilizante en el plan y en el programa diario; descarga de la orden en formato DOSIS |
| 2. Aplicación real | El aplicador confirma o corrige lo real desde el teléfono; semáforo contra el riego real del ICC (regó / no regó / cortado); arrastre de saldo |
| 3. Stock y pedido | Pedido mensual calculado con ha reales; saldo por bodega; aviso de faltante contra el pedido del mes |
| 4. Resumen y costos | Sección en el resumen ejecutivo, por cuenta y producto; correo y PDF |

**Recomendado empezar por la fase 1**, porque es lo que el equipo usa todos los días y no depende de nuevos datos.

## 7. Decisiones y preguntas abiertas

1. ¿Qué dato manda cuando la app y el libro se contradicen (ha de 6002P/6006P, mm/riego, cuentas)? Propuesta: la app
   para ha y mm/riego; el BD del libro para la cuenta.
2. **Octubre del 750:** ¿se regó, y por qué no está en el ICC?
3. ¿Qué es la letra O/P (variedad o tipo de plantación)? Hoy decide la cuenta contable.
4. ¿A qué corresponden los 513,3 L de nitrato de amonio fijos de clonales en el pedido, si su programa no lo incluye?
5. Tiosulfato, nitrato de zinc y octoborato solo aparecen en el pedido: ¿se aplican por riego como los demás?
6. ¿Quién registra lo real: un rol nuevo «aplicador» con acceso solo a la orden del día, o los usuarios actuales?
7. ¿Hay precios por producto para costear por cuenta, o solo se quiere cantidades?

## 8. Fase 1 construida [2026-11-13, solo banco de pruebas]

Decisiones de hanss: hectáreas y mm/riego los manda la app, la cuenta contable el libro (lo que no calza se
muestra); O/P = Oriente/Poniente; registran los usuarios actuales; por ahora solo cantidades (el producto ya tiene
`precio`, sin usar). Pidió que sea lo más sencillo posible.

- Sección **Fertilización** en el menú, visible **solo con datos locales** (`USE_MOCK`): en una versión publicada
  no aparece hasta que exista el backend.
- Datos: `frontend/src/data/fertilizacion.json`, generado del libro (BD, PROGRAMA, las 7 hojas de producto con sus
  340 aplicaciones con real, incluidas las secciones «segunda aplicación») y cruzado con `RIEGOS SEP A OCTUBRE.xls`.
  Lo editado en el banco queda en el navegador (`planStore.leerFert/guardarFert`).
- Cálculos puros en `frontend/src/lib/fertilizacion.ts` (14 pruebas en `fertilizacion.test.ts`).
- **Orden del día:** los bloques con riego planificado ese día, con la hora del turno del programa diario (o la del
  automático si el día no está guardado). Reparte lo pendiente del mes entre los riegos que le quedan al bloque: un
  producto por riego si alcanzan; el calcio va solo. «agregar todo a la orden» → «aplicado» (queda el usuario como
  aplicador y la cantidad real editable) → «descargar orden» en formato DOSIS (+ columna HORA). En el teléfono es una
  lista por bloque con botones grandes.
- **Mes:** aplicado / programado por bloque y producto, con total = pedido del mes.
- **Programa:** dosis por hectárea editables por sector y mes, riegos por mes, y el pedido calculado con las ha reales.
- **No calza:** aplicado sin riego en el ICC, hectáreas y mm/riego distintos, cuentas cruzadas, registros mal
  escritos y meses cerrados fuera de ±10 %.

Hallazgo nuevo: octubre está muy incompleto en el libro (p. ej. Novatec 3 de 75 L, calcio 0 de 1.621 kg): o no se
aplicó o no se registró. Y el libro trae 1,33 mm por riego en el Clonal, que con 1,333 mm/h equivale a **1 hora**:
probablemente son las horas normales del Clonal que faltaban (por confirmar).

Siguiente (fase 2): backend (tablas del §4 + rutas `campos/:id/fertilizacion`), importación del libro desde la
pantalla y semáforo contra el riego real del ICC al confirmar.

### 8.1 Ajustes y modo ayuda [2026-11-13]

- **Aplicadores** = personas externas, no usuarios. Lista editable en «ajustes» (agregar, cambiar nombre, eliminar).
  Eliminar solo los saca de la lista: lo ya registrado conserva el nombre. En la orden se elige el aplicador del día
  (se usa al marcar «aplicado») y se puede cambiar por fila. Los del libro se importaron como lista inicial.
- **Productos editables:** nombre, unidad de la dosis (kg/ha, L/ha, cc/ha), unidad de aplicación (kg / litros),
  densidad kg/L (reemplaza al factor fijo: `factorDe`), saco, riegos por mes, tope kg/ha·mm y estanque aparte; se
  agregan y se eliminan (eliminar = deja de proponerse; lo aplicado sigue a la vista). `precio` sigue sin usarse.
- **Cuentas contables editables** por bloque; una cuenta corregida deja de aparecer en «no calza».
- **Modo ayuda** (botón en el menú, se recuerda en el navegador): recorrido paso a paso por sección que resalta cada
  elemento importante y lo explica; cambia solo de pestaña cuando hace falta. Textos en `frontend/src/lib/ayuda.ts`,
  componente `frontend/src/design/Recorrido.tsx`. Cubre Planificación, Riego automatizado, Fertilización, Resumen,
  Estación climática y Usuarios (35 pasos). Apagado no muestra nada.

### 8.2 Orden descargada, rendimiento y ayuda [2026-11-20]

- **Orden descargada** (`frontend/src/lib/exportarOrdenFert.ts`) igual a la hoja DOSIS de `202510-30.xlsx`: colores del
  tema del original pasados a RGB (`#50164A` oscuro, `#F2CFEE` lila), Aptos Narrow, mismos anchos y altos (comparado en
  Excel exportando ambos a PDF). Sin columna HORA: una franja oscura separa cada turno, como en el original. Única
  diferencia a propósito: «REAL APLICADO» (el original dice «APICADO»).
- **Rendimiento:** el mock y la planilla Excel ya no viajan en el paquete principal (se cargan con `import()` solo en
  modo simulado): 494 → 337 KB (124 → 101 KB comprimido). Se rompió el ciclo de importación
  `api/index → mock → lib/programaDiario → api/index` (las librerías importan `@/api/types`). «Agregar todo a la orden»
  guarda en una sola escritura (`guardarAplicacionesFert`, lista; el backend recibirá `PUT …/aplicaciones {aplicaciones}`).
- **Modo ayuda:** foco que oscurece el resto e ilumina el elemento (recortado a lo visible), tarjeta junto al elemento,
  puntos de avance, ← → y Esc, consejos por paso, cada sección se recorre sola una vez y luego queda «ayuda de esta
  sección». Probado: 39 pasos en 6 secciones con foco y tarjeta en pantalla, escritorio y teléfono.

## 9. Lista para producción [2026-11-20, rama `feat/fertilizacion`, sin desplegar]

**Backend** (`backend/src/fertilizacion/`): `GET /campos/:campo/fertilizacion`, `PUT …/aplicaciones`,
`DELETE …/aplicaciones/:id` (solo lo anotado en la app), `PUT …/programa`, `PUT …/ajustes` (una lista: aplicadores,
productos o cuentas) y `POST …/libro` (importar el libro; solo administrador y administrador de campo, 6 por minuto,
máx. 8 MB, se revisa que sea un .xlsx real y su tamaño descomprimido). Leer puede cualquier rol del campo; escribir,
quien edita el campo. Las escrituras de un campo van en fila (candado `pg_advisory_xact_lock`).

**Importar el libro** (Ajustes → «importar libro (.xlsx)»): programa adulto/clonal, productos, aplicadores, cuentas y
lo aplicado de las hojas de producto. Se puede repetir: reemplaza solo lo que vino del libro (`origen = 'libro'`),
lo anotado en la app se conserva, productos y aplicadores no se duplican y la cuenta de un bloque solo se toma del libro
si en la app está vacía.

**Producción: qué cambia en la base.** La migración `20261113000000_fertilizacion` solo **crea** cinco tablas nuevas
(`fert_producto`, `fert_aplicador`, `fert_programa`, `fert_bloque`, `fert_aplicacion`) con claves foráneas hacia
`campos`, `bloques` y `usuarios`. No modifica ni borra nada existente. El seed no se vuelve a ejecutar sobre una base con
campos y no toca fertilización. Las tablas nuevas parten vacías: la pantalla invita a importar el libro.

**Ensayo hecho** sobre una copia local (`riego_prueba`, restaurada de `pg_dump` de la base local; ni producción ni
`riego` se tocaron):
- `prisma migrate deploy` → solo la migración de fertilización pendiente; esquema y conteos de todas las tablas
  existentes idénticos antes y después.
- Importar el libro real: 65 dosis, 340 aplicaciones, 7 productos, 6 aplicadores, 50 bloques, ningún bloque sin calce.
- Reimportar no duplica y conserva lo anotado en la app; auditor 403 al importar y al escribir; archivo que no es Excel
  400; límite de 6 importaciones por minuto responde 429.

**Al desplegar:** `bash scripts/desplegar.sh corpia@IP` (hace respaldo previo y el contenedor corre
`prisma migrate deploy`). Después, un administrador entra a Fertilización → Ajustes e importa el libro.
