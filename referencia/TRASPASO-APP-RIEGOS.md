# Traspaso — App de lectura de informes ICC (riego)

**Corpora Agrícola S.A.** · Documento de estado para continuar el desarrollo.
Actualizado: 2026-08-06.

> **Cómo usar este documento.** Reemplaza a `ESPECIFICACION-APP-RIEGOS.md` en todo lo
> que se contradiga: esa spec tiene errores de conteo y una premisa de negocio
> invertida, ambos corregidos aquí y verificados contra los archivos reales.
> La etapa 1 está **construida y funcionando**. Lo que falta es la pestaña de
> seguimiento semanal, especificada en §8.

---

## 1. Estado actual

**Etapa 1 completa y en uso.** App de escritorio PySide6 que lee el `.xls` del ICC y
produce la tabla diaria de riegos. 73 tests en verde, ~3.600 líneas.

Lo que falta: la **pestaña de seguimiento semanal** (§8). Es lo único pendiente.

### 1.1 Entorno

| | |
|---|---|
| Proyecto | `C:\Users\hanss\OneDrive\Escritorio\Proyectos\Corpora\riegos-icc` |
| Runtime | **Python 3.12.0 x64** en `C:\Python312` |
| Entorno virtual | `C:\Users\hanss\.venvs\riegos-icc` (fuera de OneDrive a propósito) |
| Base de datos | `%LOCALAPPDATA%\RiegosICC\datos.db` |
| Respaldos | `%LOCALAPPDATA%\RiegosICC\respaldo\<año>\` |
| Log | `%LOCALAPPDATA%\RiegosICC\riegos-icc.log` |

⚠️ En la máquina hay también un **Python 3.8 de 32 bits** en `Program Files (x86)`.
**No sirve**: PySide6 no publica wheels de 32 bits. Usar siempre el 3.12 x64.

```powershell
& "$env:USERPROFILE\.venvs\riegos-icc\Scripts\pythonw.exe" main.py
& "$env:USERPROFILE\.venvs\riegos-icc\Scripts\python.exe" cli.py "informe.xls" --html --xlsx
& "$env:USERPROFILE\.venvs\riegos-icc\Scripts\python.exe" -m pytest -q
```

### 1.2 Dependencias

```
xlrd==2.0.1      lectura .xls BIFF (pineado; congelado desde 2020)
XlsxWriter>=3.2  escritura .xlsx con formato condicional
PySide6>=6.7     interfaz (LGPL, enlace dinámico, apto uso interno)
openpyxl         solo para inspeccionar la planilla semanal
pytest, ruff     desarrollo
```

**Deliberadamente fuera:** `pandas` (son ~200 filas por informe; sumaría ~50 MB al
exe y empuja a escribir la lógica como transformaciones de DataFrame, que es donde
un bug como el de re-anuncios se vuelve invisible) y `pydantic` (tres archivos de
config con cinco campos; la validación a mano de `core/catalogo.py` da mejores
mensajes sin agregar un binario).

### 1.3 Estructura

```
riegos-icc/
├─ core/                     lógica pura, NO importa PySide6
│  ├─ modelo.py              dataclasses: Evento, Ciclo, RiegoDiario, Resultado
│  ├─ lector_icc.py          .xls -> filas crudas
│  ├─ parser_eventos.py      regex, normalización, clasificación, formateo
│  ├─ pareador.py            inicio -> finalizo, consolidación, jornadas
│  ├─ agregador.py           ciclos -> RiegoDiario; alertas; totales
│  ├─ impulsion.py           módulo aparte (pozo, impu+reimpu)
│  ├─ catalogo.py            carga y valida config/*.json
│  ├─ almacen.py             SQLite: eventos, informes, ediciones manuales
│  ├─ respaldo.py            copia de seguridad de cada .xls cargado
│  ├─ exportador.py          CSV / XLSX / HTML
│  └─ procesar.py            orquestador — único punto de entrada
├─ ui/
│  ├─ ventana_principal.py   todas las pestañas
│  └─ modelo_tabla.py        QAbstractTableModel genérico + paleta
├─ config/                   bloques.json, programas.json, ajustes.json
├─ tests/                    73 tests + fixtures/informe_muestra.xls
├─ main.py  cli.py  build.ps1  requirements.txt  README.md
```

**Regla arquitectónica:** `core` no importa nada de UI. Se puede usar desde un
script, un servicio o un notebook. La UI solo presenta; no calcula.

---

## 2. El informe ICC — hechos verificados

Todo lo de esta sección se comprobó ejecutando código contra
`informe icc (reporte de riego).xls`. No es interpretación.

### 2.1 Formato del archivo

- `.xls` **OLE2/BIFF real**, magic `D0 CF 11 E0 A1 B1 1A E1`. No es HTML disfrazado.
- **Una hoja**, nombre autogenerado (en la muestra `tmp4587`).
  **Leer siempre por índice 0, nunca por nombre.**
- **198 filas × 3 columnas.** Fila 1 = encabezados, 197 filas de datos, **cero filas
  vacías** (la spec decía que había filas 199-200 vacías; no existen).
- Encabezados exactos: `Tiempo Log` · `Evento` · `Falla`.
- `Tiempo Log` es un **serial de Excel en float**, `datemode = 0`.
  Se convierte con `xlrd.xldate.xldate_as_datetime(v, libro.datemode)` — **no** con
  una epoch hardcodeada, para que un libro en modo 1904 no se rompa.
  **Hay que redondear al segundo** o salen duraciones tipo `1:37:09.999983`.

### 2.2 La columna `Falla`

**Existe como encabezado, pero tiene 0 datos en las 197 filas.** Verificado celda a
celda: `ctype = 0` (vacía) en todas. Por eso en Excel parece que no existe.
La app la captura por si algún día trae algo, pero no depende de ella.
**No vale la pena seguir investigándola** hasta que aparezca un informe con contenido.

### 2.3 Formato del campo `Evento`

Dos formas y solo dos:

```
Programa de Irrigacion {PROGRAMA} inicio. Agua Restante: {H:MM:SS}
Programa de Irrigacion {PROGRAMA} finalizo. Agua Restante: {H:MM:SS}. Caudal: {N} m³/h Flujo Expectativo {N} m³/h
```

Trampas, todas verificadas:

| # | Trampa | Detalle |
|---|---|---|
| 1 | Decimal con coma | `79,1` `0,00`. Sin separador de miles |
| 2 | `m³/h` opcional | `Caudal: 0,00 Flujo Expectativo 0,00` viene sin unidades |
| 3 | Horas > 24 | `99:00:00`, `31:14:00`. **No parsear como hora del día** |
| 4 | `finalizo` sin tilde | literal |
| 5 | `Irrigacion` sin tilde | literal |
| 6 | Mayúsculas inconsistentes | `6252O` y `6754o`. Normalizar a mayúsculas |
| 7 | Paréntesis en el nombre | `impu+reimpu (INVIERNO)` |
| 8 | Flujo esperado = 0 | 5 bloques lo traen en 0. **Nunca dividir sin verificar** |
| 9 | Timestamps idénticos | 1 par en la muestra. Desempatar por fila original |

El regex de `core/parser_eventos.py` **acierta 197 de 197**, cero cuarentena.

### 2.4 Conteos reales de la muestra

⚠️ **Los conteos de §11.1 de la spec original están mal.** Valores reales:

| Métrica | Spec decía | **Real** |
|---|---|---|
| Filas de datos | 198 | **197** |
| Eventos BLOQUE | 48 | **35** |
| Eventos IMPULSIÓN | ~131 | **118** (`impu+reimpu` 114 + `pozo` 4) |
| Eventos ORNAMENTAL | ~18 | **44** |
| Bloques con actividad | 14 | 14 ✓ |
| No clasificados | 0 | 0 ✓ |

35 + 118 + 44 = 197 ✓

Rango: `2026-07-09 22:21:18` → `2026-07-10 16:27:27` (18,1 h de reloj).
96 ciclos totales: 15 de bloque, 22 ornamentales, 57 `impu+reimpu`, 2 `pozo`.

### 2.5 Horas-bloque ≠ tiempo transcurrido

**Los bloques riegan en paralelo**: verificado, hasta **6 abiertos simultáneamente**
(el 2026-07-10 a las 08:39). Por eso la suma de horas puede superar las horas de la
jornada y es correcto.

| | |
|---|---|
| 14 bloques | **25,22 h-bloque** |
| ornamentales reimpulsión | 4,13 h |
| ventana del informe | 18,1 h de reloj |

Nunca etiquetar ese total como "horas reales" a secas: es **horas-bloque**.

---

## 3. Los tres algoritmos que importan

### 3.1 `Agua Restante` es un contador regresivo — el reloj NO sirve

```
horas_reales = Agua Restante(inicio) − Agua Restante(finalizo)
```

Calculado **siempre dentro de un mismo ciclo cerrado**. El programa queda "abierto"
esperando turno o presión, pero el contador no corre durante esa espera.

| Bloque | Horas reales | Horas de reloj | Error si se usa reloj |
|---|---|---|---|
| `7001O` | **1,6194** | 7,6344 | +371 % |
| `7503O` ciclo 1 | **0,5383** | 6,0539 | +1024 % |

La app guarda las horas de reloj y las muestra en el detalle de ciclos, **solo para
auditar y para que se vea por qué no sirven**.

### 3.2 Consolidación de re-anuncios

Un mismo programa emite **varios `inicio` sin `finalizo` intermedio**. Son re-anuncios
del mismo ciclo, no riegos distintos.

- `650 6501o`: 4 `inicio` + 1 `finalizo` → **1 ciclo**
- `600 6002p`: 3 `inicio` + 1 `finalizo` → **1 ciclo**

**Decisión implementada, distinta de la spec:** se conserva el `Agua Restante` del
**PRIMER** `inicio`, no el mayor. Solo se diferencian cuando un re-anuncio trae un
valor *más alto* — o sea una recarga a mitad de ciclo — y ahí el máximo inflaría las
horas con agua que nunca se aplicó. El aumento se registra como anomalía visible.

### 3.3 Continuación vs. programación nueva

Un ciclo que arranca exactamente donde terminó el anterior es la **reanudación del
mismo riego**:

```python
es_continuacion = (ciclo.restante_inicio == anterior.restante_fin
                   and anterior.restante_fin > 0)
```

Caso real `7503O`: parte en 2:30:00, corta en 1:57:42, el segundo ciclo arranca justo
en 1:57:42. Lo programado fueron **2:30, no 2:30 + 1:57:42**.

### 3.4 Jornada

La jornada de riego es nocturna y cruza la medianoche.

```python
jornada = ts.date() + 1 día  si ts.time() >= hora_corte  else  ts.date()
```

`hora_corte` configurable, hoy **20:00**. Con esa regla toda la muestra
(09-jul 22:21 → 10-jul 16:27) cae en **una sola jornada: 2026-07-10**.

⚠️ La hora de corte **sigue sin confirmarse con operaciones**.

### 3.5 Huérfanos y persistencia

`inicio` sin `finalizo` (o al revés) **no es un error**: el informe se baja desde un
punto cualquiera. Se registran como `SIN_CIERRE` / `SIN_INICIO` con horas `null`.

**Diseño clave:** en SQLite se guardan los **eventos crudos**, no los ciclos. Los
ciclos se recalculan siempre sobre la unión de todo lo almacenado. Tres consecuencias
buscadas:

1. Un riego que empieza en el informe de hoy y cierra en el de mañana **se arma solo**
   al cargar el segundo. Hay test que lo verifica.
2. Reimportar el mismo archivo **no duplica** (dedupe por `sha1(ts|texto)`).
3. Si se agrega un programa al catálogo, **todo el historial se reclasifica**, porque
   el texto original sigue ahí y se re-parsea al cargar.

---

## 4. Resultados esperados de la muestra (contrato de tests)

Jornada **2026-07-10**. Estos 14 bloques + 1 ornamental son todo lo que ocurrió.

| Bloque | Ciclos | Rest. ini | Rest. fin | **Horas reales** | Programado | Estado | Caudal | Esperado | Desv. |
|---|---|---|---|---|---|---|---|---|---|
| 6002P | 1 ⚠️ | 2:00:00 | 0:00:00 | **2,0000** | 2,00 | OK | 41,40 | 0,00 | n/d |
| 6252O | 1 | 0:37:24 | 0:00:00 | **0,6233** | 0,62 | OK | 79,10 | 88,20 | −10,3 % |
| 6252P | 1 | 2:00:00 | 0:00:00 | **2,0000** | 2,00 | OK | 61,00 | 62,20 | −1,9 % |
| 6254O | 1 | 2:00:00 | 0:00:00 | **2,0000** | 2,00 | OK | 76,00 | 86,30 | −11,9 % |
| 6501O | 1 ⚠️ | 2:00:00 | 0:00:00 | **2,0000** | 2,00 | OK | 62,20 | 59,90 | +3,8 % |
| 6505O | 1 | 2:00:00 | 0:00:00 | **2,0000** | 2,00 | OK | 39,90 | 39,90 | 0,0 % |
| **6751O** | 1 | 2:00:00 | **1:45:39** | **0,2392** | 2,00 | 🔴 INCOMPLETO | 52,20 | 0,00 | n/d |
| 6751P | 1 | 2:00:00 | 0:00:00 | **2,0000** | 2,00 | OK | 56,30 | 0,00 | n/d |
| 6754O | 1 | 3:17:27 | 0:00:00 | **3,2908** | 3,29 | OK | 48,30 | 0,00 | n/d |
| **7001O** | 1 | 2:00:00 | **0:22:50** | **1,6194** | 2,00 | 🔴 INCOMPLETO | 35,27 | 42,47 | −17,0 % |
| 7251O | 1 | 2:00:00 | 0:00:00 | **2,0000** | 2,00 | OK | 45,70 | 40,60 | +12,6 % |
| **7252O** | 1 | 2:00:00 | **0:55:48** | **1,0700** | 2,00 | 🔴 INCOMPLETO | 26,00 | 26,00 | 0,0 % |
| 7253O | 1 | 2:30:00 | 0:00:00 | **2,5000** | 2,50 | OK | 34,50 | 39,10 | −11,8 % |
| **7503O** | **2** | 2:30:00 | **0:37:37** | **1,8731** | 2,50 | 🔴 INCOMPLETO | 19,15 | 0,00 | n/d |
| ORNAMENTALES REIMPULSION | 22 | 5:00:00 | 0:52:00 | **4,1333** | 5,00 | 🔴 INCOMPLETO | 0,00 | 0,00 | n/d |

⚠️ = caso de consolidación de re-anuncios. `6501O` tiene 4 `inicio` y `6002P` tiene 3;
ambos deben dar **exactamente 1 ciclo**.

**Detalle de `7503O`** (único bloque con 2 ciclos reales):

| Ciclo | Rest. inicio | Rest. fin | Horas |
|---|---|---|---|
| 1 | 2:30:00 | 1:57:42 | 0,5383 |
| 2 | 1:57:42 | 0:37:37 | 1,3347 |
| **Total** | | | **1,8731** |

**Impulsión:**

| Programa | Ciclos | Horas bombeo | Restante ini → fin | Consumo | Recargas |
|---|---|---|---|---|---|
| `impu+reimpu (INVIERNO)` | 57 | 11,93 h | 98:12:00 → 87:06:00 | 68,1 % | 1 |
| `pozo` | 2 | 18,08 h | 31:14:00 → 80:57:00 | 99,9 % | 1 |

El caudal de estos programas siempre viene `0,00` → **no se calcula desviación**.

---

## 5. ⚠️ Corrección de premisa: la planilla se llena DESDE el informe

Esto invalida buena parte de la spec original y ya está corregido en el código.

**Palabras del usuario:**

> *"La planilla se llena a través de la información que entrega el reporte, no al
> revés. La planificación se hace en base a lo que se decida, que muchas veces es
> 2,5 h, puede ser más o menos dependiendo de la humedad del suelo. La planilla es
> el registro de lo que se sabe a través del ICC, si los caseteros están cumpliendo
> con las horas de riego."*

> *"No tienen que coincidir a menos que sean literalmente las mismas fechas."*

### Consecuencias implementadas

- **Se eliminaron las tres "bases BETA"** (A=Planilla, B=ICC, C=Histórico) que se
  habían construido antes de aclarar esto. Quedó **un solo número**.
- **`Programado`** = `Agua Restante` al inicio del ciclo = lo que el PIU tenía
  cargado. Sale del propio informe.
- Se quitaron de la configuración: `horas_nominales_default`, `horas_nominales` por
  bloque, `baseline_activo`.
- El efecto se nota: **los bloques OK ahora dan 100 % de cumplimiento**. Antes daban
  80 % por compararlos contra un 2,5 que no correspondía.

**Las horas del ICC llegan por salidas digitales desde un PIU.** Nadie las digita, así
que ese valor *es* la referencia.

`config/bloques.json` conserva solo: qué bloques existen y la **tasa del emisor**, que
es una propiedad física del gotero.

---

## 6. Lo que está construido

### 6.1 Pestañas

| Pestaña | Qué hace |
|---|---|
| **Resumen del informe** | Primera pantalla. **Solo lo que ocurrió en ese informe** (15 filas, no 47). KPIs arriba, tabla ordenada por urgencia, "qué revisar" abajo en lenguaje de terreno. Columnas: `Bloque · Riegos · Horas regadas · Programado · Cumpl. % · Sin regar · Estado · Qué pasó` |
| **Riego diario** | El catálogo completo, incluidos los bloques que no regaron (en gris). Vista Simple (9 col.) o Completa/auditoría (17 col.) |
| **Detalle de ciclos** | Ciclo por ciclo, con nº de fila del `.xls` para auditar y las horas de reloj |
| **Impulsión** | `pozo` e `impu+reimpu`, con las recargas del contador |
| **No clasificados** | Cuarentena. Si tiene algo, hay que mirarlo |
| **Datos** | Qué informes se cargaron, cuántos eventos aportó cada uno, quitar uno, vaciar todo |

### 6.2 Reglas de presentación

- 🔴 **rojo** = INCOMPLETO (quedó agua sin regar)
- 🟠 **ámbar** = SIN CIERRE (huérfano) o cumplimiento bajo umbral
- ⚪ **gris** = sin actividad en la jornada
- 🔵 **azul** = celda editada a mano

**Un bloque sin riego NO es una falla.** Los días de riego oscilan según humedad de
suelo y otros criterios agronómicos. Se muestra en gris, neutro, con una columna
*Días* que indica la antigüedad del último riego. Nunca como alarma.

### 6.3 Edición manual

Dos columnas se editan con doble clic o `F2`, en *Resumen* y en *Riego diario*:

| Columna | Acepta |
|---|---|
| **Programado** | `2,5` o `2:30:00`. El cumplimiento se recalcula solo |
| **Qué pasó / Observaciones** | texto libre |

Tres reglas idénticas para ambas:

1. **Lo original nunca se pisa.** Quedan guardados aparte y salen en el Excel en
   columnas propias (*Programado según el informe*, *Observaciones de la app*).
2. **Celda vacía** = volver a lo original.
3. Se guarda en el historial y **sobrevive a recargar el informe**.

### 6.4 Respaldo y reinicio

Cada `.xls` que se abre **se copia antes de procesarse**:

```
respaldo\2026\2026-07-09__informe icc (reporte de riego).xls
```

Se nombra con la fecha del **primer evento del informe**, no la de importación: así
quedan ordenados por el período que cubren. No duplica (compara por contenido).
Configurable con `carpeta_respaldo` en `ajustes.json` — **conviene apuntarlo a OneDrive
o red**, porque el usuario confirmó que *"se debe guardar todo por trazabilidad"*.

El botón **Reiniciar** vacía el historial y las ediciones manuales y limpia la
pantalla. **No toca los `.xls` originales ni los respaldos**: eso es lo que lo hace
seguro. Verificado que tras reiniciar se puede recargar todo y salen los mismos números.

### 6.5 Exportación

- **CSV** con `;` y coma decimal (abre directo en Excel en español)
- **XLSX** con colores, autofiltro y 4 hojas: Riego diario, Ciclos, Impulsión, No clasificados
- **HTML** autocontenido, tema claro/oscuro, para mandar por correo

Los exportables llevan **siempre todas las columnas**, aunque la pantalla muestre menos.

### 6.6 Configuración

`config/*.json`, editables sin recompilar; `F5` recarga en caliente.
La validación da mensajes explícitos y **acepta comas decimales** (`"2,66"`) avisando,
porque es lo que un usuario chileno va a escribir.

| Archivo | Contiene |
|---|---|
| `bloques.json` | los 46 bloques y la tasa del emisor |
| `programas.json` | catálogos de impulsión y ornamentales, + prefijos tolerantes |
| `ajustes.json` | hora de corte, umbrales, respaldo |

Clasificación por **nombre, nunca por comportamiento**: `ornamentales reimpulsion`
cicla igual que la impulsión (22 ciclos en 2 días) y sin embargo es un dato válido.
Existe match tolerante por nombre base sin paréntesis (resuelve un futuro
`impu+reimpu (VERANO)`) y por prefijo; **todo lo que entra por regla tolerante se
avisa** en la pestaña de cuarentena para que se agregue explícitamente.

---

## 7. La planilla semanal — estructura real

Archivo: `Seguimiento Riegos Semanal  2026 (copia).xlsx`, **35 hojas**.

⚠️ **Los layouts no son homogéneos entre hojas.** Hay al menos dos:

### 7.1 Layout A — 14 días (`Semana 30`, `Semana 32`)

Es el de la captura que mandó el usuario. **`Semana 30` es exactamente esa captura.**

| Zona | Contenido |
|---|---|
| Fila 2 | `lunes … domingo` **dos veces** (D:Q = 14 columnas) |
| Fila 3 | fechas. La primera fija, el resto `=anterior+1`. En Semana 30: 13-jul a 26-jul |
| Fila 4 | **ETo por día**, a mano |
| Fila 5 | **Preci(mm) por día**, a mano |
| Filas 6-51 | los 46 bloques |
| Filas 52-53 | `ornamentales Oficina` y `ornamentales Reimpulsion`, **en la columna A** y **sin fórmulas** |
| A / B | `ÚLTIMO RIEGO LARGO` (a mano) y `PRÓXIMO = A + 15` |
| R3 | `=AVERAGE(K4:Q4)` — ETo promedio, **solo segunda semana** |
| S3 | `=SUM(K5:Q5)` — precipitación, **solo segunda semana** |
| R | `=COUNT(K:Q)` — días regados, **solo segunda semana** |
| S (`pp`) | `=2.66*2` — tasa × horas **fijas escritas a mano** |
| T (`mm total`) | `=(S*R)+$S$3` |
| U (`100%`) | `=7*$R$3` — demanda |
| V (`Reposición`) | `=T*100/U` |

Los "13, 14, 15…" que se ven en la captura son las **fechas de la fila 3**; la fila 2
con `lunes/martes` quedó cortada arriba.

### 7.2 Layout B — 7 días (`Semana 24`)

- D:J = 7 días (una semana)
- K = `=COUNT(D:J)`, L = `=2.66*2`, M = `=(L*K)+$L$3`, N = `=7*$K$3`, O = `=M*100/N`
- **Q = `=SUM(D:J)`** (horas acumuladas), R = `2.66` (tasa), **S = `=Q*R`**

Este `=Q*R` es el criterio **correcto**: mm = horas realmente regadas × tasa.

### 7.3 🐞 Dos errores reales en la planilla

**1. `Semana 30` cuenta la semana equivocada.** `COUNT(K:Q)` mira del 20 al 26 de
julio, pero los riegos anotados están en las columnas **E y F — 14 y 15 de julio**.
Hay **12 bloques con 7,5 h anotadas que la planilla cuenta como 0 días regados**
(filas 9, 10, 16, 25, 26, 30, 34, 36, 42, 46, 48, 49).

Eso produce el `1145 %` de la captura: como `R = 0`, entonces
`T = 0 + 82,29` (pura lluvia) y `V = 82,29 × 100 / 7,19 = 1145 %`.

**2. `pp` ignora las horas que realmente se anotaron.** Dice `=2.66*2` — tasa por 2 h
fijas — mientras en la celda del día hay `7,5`. **El usuario confirmó que se use
horas realmente regadas** (criterio de `Semana 24`).

### 7.4 🐞 Discrepancia de tasa del emisor

Se escanearon las 35 hojas buscando las fórmulas `=tasa*horas`:

| Bloque | Tasas encontradas |
|---|---|
| **7003O** | **1,99 en 2 hojas · 2,66 en 33 hojas** |
| todos los demás | consistentes |

`config/bloques.json` tiene hoy **1,99** para `7003O` (venía de la spec original, que
lo sacó de la hoja `semana8 real`). **La evidencia apunta a 2,66.**
→ Pregunta abierta, ver §9.

Tasas consolidadas del resto: `2,66` salvo `6002P`=1,99 · `6006P`=2,22 ·
`6251O`=1,77 · `6252O`=2,22.

### 7.5 Orden de bloques

El orden de la planilla difiere del de `config/bloques.json` **solo en el sector 725**:
la planilla pone `7251P…7254P` **antes** de `7251O…7254O`; el JSON al revés.
Para que la pestaña semanal se pueda comparar lado a lado, **hay que alinear el JSON
al orden de la planilla**:

```
6001P 6002P 6003P 6004P 6005P 6006P
6251O 6252O 6253O 6254O   6251P 6252P 6253P 6254P
6501O 6502O 6503O 6504O 6505O   6501P 6502P 6503P
6751O 6752O 6753O 6754O   6751P 6752P 6753P
7001O 7002O 7003O 7004O 7005O
7251P 7252P 7253P 7254P   7251O 7252O 7253O 7254O
7501O 7502O 7503O 7504O
```

---

## 8. LO QUE FALTA: pestaña de seguimiento semanal

**Ubicación:** entre *Resumen del informe* y *Riego diario*.

### 8.1 Decisiones ya tomadas por el usuario

| # | Decisión |
|---|---|
| 1 | **Una sola semana, lunes a domingo** (7 columnas). No las 14 de la planilla |
| 2 | Filas ordenadas por bloque (`6001P`, `6002P`, … hacia abajo) |
| 3 | **Todos los bloques salen sí o sí**, aunque no tengan actividad |
| 4 | **`pp` = tasa × horas realmente regadas** (criterio de `Semana 24`, no el hardcodeado) |
| 5 | El `1` de la columna `100%` es el **objetivo de reposición** |
| 6 | **ETo y Preci(mm) se escriben a mano y se guardan POR FECHA** (no se reescriben al recargar) |
| 7 | La semana se **elige según el informe cargado, pero debe ser dinámica** (poder moverse a otra semana) |
| 8 | Al rellenar lo manual, **los promedios y derivados se recalculan solos** |
| 9 | `PRÓXIMO RIEGO LARGO = ÚLTIMO + 15` está bien |
| 10 | `ÚLTIMO RIEGO LARGO`: que se pueda **poner a mano O deducir del historial de riegos del bloque** |
| 11 | Cuando se sume un informe nuevo, **lo regado debe caer automáticamente en la columna del día**, con las horas reales (si fue deficiente, lo que realmente se regó) |

El usuario también sugirió *"poner algún filtro de fechas así las semanas se cumplen,
e ir ordenando en base a eso"* — o sea un selector de semana en la parte superior.

### 8.2 Columnas propuestas

```
Último riego largo | Próximo riego largo | Bloque |
lun dd-mm | mar | mié | jue | vie | sáb | dom |
Días regados | pp | mm total | 100% | % Reposición
```

Con dos filas especiales arriba de los bloques, editables:
- **ET0** — un valor por día
- **Preci(mm)** — un valor por día

### 8.3 Fórmulas a implementar

```
horas[día]        = horas REALES regadas por el bloque en esa jornada (del informe)
días_regados      = cantidad de días con horas > 0
horas_totales     = suma de horas de los 7 días
pp                = horas_totales × tasa_emisor            <- criterio Semana 24
eto_promedio      = promedio de ET0 de los 7 días
precipitacion_sem = suma de Preci(mm) de los 7 días
mm_total          = pp + precipitacion_sem
demanda           = 7 × eto_promedio
reposicion_pct    = mm_total × 100 / demanda               <- solo si demanda > 0
proximo_largo     = ultimo_largo + 15 días
```

### 8.4 Diseño técnico sugerido

- **`core/semanal.py`** nuevo, puro, con `Semana` y `FilaSemanal` y una función
  `construir(lunes, riegos, catalogo, clima, riegos_largos) -> Semana`.
- **`core/procesar.py`**: agregar `procesar_historial(catalogo, almacen, jornadas)`
  que trabaje desde la base sin leer un archivo — la semana puede abarcar días que no
  están en el informe recién cargado.
- **`core/almacen.py`**: dos tablas nuevas
  - `clima(fecha PK, eto, precipitacion)`
  - `riego_largo(clave PK, fecha, origen)` — `origen` = `manual` | `historial`
- **UI**: reutilizar `ui/modelo_tabla.py`. Las filas ET0 y Preci pueden ser dos
  objetos más de la misma lista con un campo `tipo`, para que las columnas queden
  alineadas sin trucos de layout.
- La detección automática de riego largo necesita un umbral de horas configurable
  (`horas_riego_largo` en `ajustes.json`). Ver §9.

---

## 9. Preguntas abiertas

### 9.1 Bloquean la pestaña semanal

1. **La jornada cruza la medianoche.** El riego que va de `09-jul 22:21` a
   `10-jul 16:27`, ¿en qué columna cae: la del **9** o la del **10**? Hoy la app lo
   asigna a la jornada **10** (regla de corte 20:00). *Sin respuesta.*
2. **Un bloque que riega dos veces el mismo día:** ¿se suman las horas en una celda o
   van separadas? Hoy la app las suma. *Sin respuesta.*
3. **Ornamentales en la vista semanal:** la planilla los tiene en las filas 52-53 sin
   fórmulas. ¿Se incluyen? *Sin respuesta.*
4. **¿Qué cuenta como "riego largo"** para deducirlo del historial? El glosario dice
   6 h cada 15 días, pero en la planilla se anotan **7,5 y 8,5 h**. Hace falta un
   umbral. *Sin respuesta.*
5. **Tasa de `7003O`: ¿1,99 o 2,66?** La evidencia dice 2,66 (33 hojas contra 2).
   *Sin respuesta.*

### 9.2 Del negocio, aún sin cerrar

6. **Tolerancia aceptada:** si regó 1,90 de 2,00 h, ¿está bien o está malo? Hoy el
   umbral es 90 %, cifra puesta por el desarrollador, no por el usuario.
7. **Hora de corte de jornada:** se propuso 20:00. El usuario mencionó que *"hay un
   Excel con los riegos diarios y sus horas asociadas"* — **ese archivo no está en la
   carpeta y haría falta**; probablemente responde esta pregunta.
8. **Umbral de desviación de caudal:** hoy −15 %, cifra del desarrollador.
9. **Flujo Expectativo = 0** en 5 bloques (`6754O`, `6002P`, `6751P`, `6751O`,
   `7503O`): ¿falta configurarlos en el ICC o es esperable?
10. **Informes que abarcan un mes:** el usuario confirmó que el informe se puede bajar
    *"día, semana, mes o según lo que estimen conveniente"*. Con una fila por bloque
    **por día**, el Resumen se iría a cientos de filas. ¿Agrupar por período?
11. **Nombre exacto de `ornamentales Oficina` en el ICC.** Está en la planilla pero no
    aparece en el informe de muestra.
12. **¿Existe `impu+reimpu (VERANO)`?** El `(INVIERNO)` lo sugiere. El match tolerante
    ya lo resolvería, avisando.
13. **La tasa del emisor**, ¿sigue vigente? Se extrajo de fórmulas de la planilla y es
    lo único en la app que no viene del informe. De ahí salen los `mm aplicados`.
14. **¿La app debe terminar llenando la planilla semanal o reemplazarla?**

### 9.3 Respondidas — no volver a preguntar

- Quién carga las horas en el ICC → **nadie**: llegan por salidas digitales desde un PIU.
- Riego cortado → **marcarlo en rojo**; si se reactiva, se retoma.
- Frecuencia de descarga del informe → **día, semana o mes, según convenga**.
- Rango de fechas → **lo eligen ellos**, libre.
- Informes anteriores → **se debe guardar todo por trazabilidad**.
- Columna `Falla` → **existe pero está vacía**; no perseguirla.
- Persistencia → **SQLite local por ahora**.
- Probar contra la planilla existente → **no**: generar archivos aparte, están en
  período de prueba y prefieren ir probando con Excel nuevos.

---

## 10. Errores que no hay que volver a cometer

Cada uno corresponde a algo verificado contra los datos reales.

1. ❌ **Calcular horas como `timestamp_fin − timestamp_inicio`.** Error de hasta 1024 %.
2. ❌ **Tratar múltiples `inicio` seguidos como riegos distintos.** `6501O` daría 4.
3. ❌ **Usar el `Agua Restante` mayor al consolidar re-anuncios.** Infla las horas con
   agua que nunca se aplicó. Usar el del primer `inicio`.
4. ❌ **Sumar el programado de un ciclo que es continuación de otro.** `7503O` daría
   4:27 en vez de 2:30.
5. ❌ **Clasificar programas por comportamiento en vez de por nombre.** Descartaría
   `ornamentales reimpulsion`, que es un dato válido.
6. ❌ **Descartar en silencio lo que no se entiende.** Todo a cuarentena visible.
7. ❌ **Dividir por `Flujo Expectativo` sin verificar que sea > 0.** 5 bloques lo traen en 0.
8. ❌ **Parsear `Agua Restante` como hora del día.** Hay valores de `99:00:00`.
9. ❌ **Comparar contra la planilla semanal.** Se llena *desde* el informe, no al revés.
10. ❌ **Asumir que el contador siempre baja.** `pozo` sube de `31:14` a `99:00` (recarga).
11. ❌ **Leer la hoja del `.xls` por nombre.** Es autogenerado (`tmp4587`).
12. ❌ **Llamar "horas reales" a la suma de horas de todos los bloques.** Son
    **horas-bloque**: riegan en paralelo, hasta 6 a la vez.
13. ❌ **Mostrar los bloques sin riego como si fueran una falla.** Los días de riego
    oscilan según humedad de suelo.
14. ❌ **Pisar un valor original al editar a mano.** Guardar aparte; vacío = revertir.
15. ❌ **Mezclar lógica y UI.** `core` no importa PySide6.
16. ❌ **Poner el SQLite en OneDrive o en red.** Se corrompe. Va en `%LOCALAPPDATA%`.
17. ❌ **Usar `--onefile` en PyInstaller.** Lo bloquea el antivirus corporativo.
    Usar `--onedir --noupx` y excluir los módulos Qt no usados.
18. ❌ **Instalar sobre el Python 3.8 de 32 bits.** PySide6 no tiene wheels de 32 bits.

---

## 11. Roadmap

| Etapa | Alcance | Estado |
|---|---|---|
| 1 | Parser, tabla diaria, colores, export, impulsión, cuarentena | ✅ **hecho** |
| 1.5 | Historial SQLite, respaldo, reinicio, edición manual | ✅ **hecho** |
| **2** | **Pestaña de seguimiento semanal (§8)** | ⬅ **siguiente** |
| 3 | Integrar ETo de DropControl y calcular reposición sin escribirlo a mano | pendiente |
| 4 | Alertas agronómicas: caudal bajo recurrente, reposición bajo umbral, riego largo vencido | pendiente |
| 5 | Reporte de cumplimiento por casetero | pendiente |
| 6 | Publicar a SharePoint / Power BI | evaluar |
