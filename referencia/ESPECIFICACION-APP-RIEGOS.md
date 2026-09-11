# Especificación — App de Lectura de Informes ICC (Riego)

**Corpora Agrícola S.A.**
Documento de traspaso para sesión de desarrollo. Versión 1.0 — 2026-08-05.

> **Cómo usar este documento.** Contiene todo el análisis ya hecho sobre los archivos
> reales (`informe icc (reporte de riego).xls` y `Seguimiento Riegos Semanal 2026.xlsx`).
> No hace falta re-descubrir el formato: está documentado abajo con valores exactos
> extraídos de los archivos, incluyendo casos borde reales y datos de prueba con
> resultados esperados. Los Excel se adjuntan aparte solo como referencia visual.

---

## 1. Contexto de negocio

### 1.1 El problema

**ICC** es el sistema que digitaliza los riegos del campo. Genera un informe (`.xls`) con
un log cronológico de eventos: cada vez que un programa de irrigación inicia o finaliza.

Hoy **una persona lee ese informe a mano** para extraer la información útil y traspasarla
a una planilla de seguimiento semanal. Es lento y propenso a error porque:

- **~75% de las filas es ruido.** En el informe de muestra, de 198 eventos solo ~48
  corresponden a bloques de riego reales. El resto son ciclos de bombeo (`pozo`,
  `impu+reimpu`) que arrancan y paran cada ~15 minutos.
- **No todo riego sirve.** Un riego sin evento de finalización, o que finalizó con horas
  pendientes, no es un riego completo y no puede contarse igual.
- **La información está enterrada en texto libre**, no en columnas.

### 1.2 Qué debe hacer la app (alcance de esta etapa)

Leer el `.xls` del ICC y producir una **tabla diaria limpia** de riegos por bloque, con:

1. El ruido de impulsión eliminado (pero contabilizado aparte).
2. Horas **reales** efectivamente regadas por bloque.
3. Horas **nominales** que correspondían según programación.
4. Marca visual en rojo de los riegos incompletos.
5. Comparación caudal real vs. caudal esperado.

### 1.3 Por qué importa el dato "real vs. nominal"

Los **caseteros** son las personas encargadas de ejecutar los riegos en terreno. La
planilla de seguimiento registra horas **nominales** (2,5 h / 3 h / 6 h — lo que
*debería* haberse regado). El ICC registra lo que **realmente** ocurrió.

La app debe mostrar **ambas** y su diferencia. Ese delta es el instrumento de control
de gestión: permite saber si el riego se ejecutó como corresponde. Es un objetivo
explícito del usuario, no un extra.

---

## 2. Glosario de variables

| Término | Significado |
|---|---|
| **ICC** | Sistema que digitaliza los riegos. Genera el informe `.xls` de entrada. |
| **DropControl** | Sistema externo del que se obtiene el **ETo**. Fuera del alcance de esta etapa. |
| **ETo** | Evapotranspiración de referencia (mm/día). Cuánto transpira/evapora el cultivo. Es la *demanda* de agua. Se planifica según la época del año. |
| **Bloque** | Unidad mínima de riego. Código de 5 caracteres: `6252O`. |
| **Sector** | Agrupación de bloques. Los 3 primeros dígitos del bloque: `600`, `625`, `650`, `675`, `700`, `725`, `750`. |
| **O / P** | Sufijo del bloque = **Oriente** / **Poniente**. Tienen frecuencias de riego distintas (ver notas en planilla: *"pomiente a los 7"*, *"oriente a los 10"* → días entre riegos). |
| **Programa de Irrigación** | Entidad que el ICC arranca y detiene. Puede ser un bloque, un ornamental o una impulsión. |
| **Agua Restante** | ⚠️ **NO es volumen. Es un contador regresivo de tiempo de riego pendiente** (`HH:MM:SS`). Ver §3.3. |
| **Caudal** | Caudal real medido en m³/h. |
| **Flujo Expectativo** | Caudal esperado/teórico en m³/h. La desviación indica obstrucción, rotura o falla de bomba. |
| **Impulsión / Reimpulsión** | Sistema de bombeo (`pozo`, `impu+reimpu`). No es un bloque de riego. Se contabiliza aparte. |
| **Riego largo** | Riego extendido (6 h) que se hace cada 15 días por bloque. En la planilla: `FECHA PRÓXIMO = FECHA ÚLTIMO + 15`. |
| **Tasa del emisor** | mm/h que entrega el gotero/aspersor del bloque. Fija por bloque. Valores reales: 1,77 / 1,99 / 2,22 / 2,66. |
| **Reposición** | `% = mm aplicados × 100 / demanda`. El KPI final de la planilla. |
| **Casetero** | Persona encargada de ejecutar los riegos en terreno. |
| **Jornada de riego** | Ciclo operativo real. **No coincide con el día calendario** (ver §6.1). |

---

## 3. Formato del informe ICC — especificación exacta

### 3.1 Estructura del archivo

- **Formato:** `.xls` binario OLE2/BIFF real. Verificado por magic bytes `D0 CF 11 E0 A1 B1 1A E1`.
  **No** es HTML ni XML disfrazado. Se lee con `xlrd >= 2.0` (que soporta solo `.xls`, exactamente lo que necesitamos).
- **Una sola hoja.** Nombre autogenerado y variable (en la muestra: `tmp4587`).
  **Leer siempre la hoja por índice `0`, nunca por nombre.**
- **3 columnas:** `Tiempo Log` | `Evento` | `Falla`
- **Fila 1 = encabezados.** Los datos empiezan en la fila 2.
- Puede haber filas vacías al final (en la muestra, filas 199-200).
- La columna `Falla` viene vacía en la muestra, pero **debe capturarse igual** — es el
  canal por donde el ICC reportaría errores.

### 3.2 Formato de la fecha

`Tiempo Log` es un **serial de Excel en float**, no un texto ni un datetime.

```
46212.9314583333  →  2026-07-09 22:21:18
```

Conversión (epoch 1899-12-30):

```python
from datetime import datetime, timedelta
EPOCH = datetime(1899, 12, 30)

def desde_serial(v: float) -> datetime:
    dt = EPOCH + timedelta(days=float(v))
    # El float arrastra error; redondear al segundo es obligatorio.
    return (dt + timedelta(microseconds=500_000)).replace(microsecond=0)
```

⚠️ Sin el redondeo al segundo, las duraciones calculadas salen con residuos tipo
`1:37:09.999983` y las comparaciones exactas fallan.

### 3.3 Formato del campo `Evento`

Dos formas, y solo dos:

```
Programa de Irrigacion {PROGRAMA} inicio. Agua Restante: {H:MM:SS}

Programa de Irrigacion {PROGRAMA} finalizo. Agua Restante: {H:MM:SS}. Caudal: {N} m³/h Flujo Expectativo {N} m³/h
```

Ejemplos reales del archivo:

```
Programa de Irrigacion 625 6252O inicio. Agua Restante: 0:37:24
Programa de Irrigacion 625 6252O finalizo. Agua Restante: 0:00:00. Caudal: 79,1 m³/h Flujo Expectativo 88,2 m³/h
Programa de Irrigacion impu+reimpu (INVIERNO) finalizo. Agua Restante: 98:10:00. Caudal: 0,00 Flujo Expectativo 0,00
Programa de Irrigacion pozo inicio. Agua Restante: 31:14:00
Programa de Irrigacion ornamentales reimpulsion inicio. Agua Restante: 5:00:00
```

**Trampas del formato, todas verificadas en el archivo real:**

| # | Trampa | Detalle |
|---|---|---|
| 1 | **Decimal con coma** | `79,1` `0,00` `19,43`. Hay que reemplazar `,` por `.`. No hay separador de miles. |
| 2 | **`m³/h` es opcional** | `Caudal: 0,00 Flujo Expectativo 0,00` viene **sin unidades**, mientras `Caudal: 79,1 m³/h Flujo Expectativo 88,2 m³/h` sí las trae. El regex debe hacer la unidad opcional. |
| 3 | **Horas > 24** | `99:00:00`, `31:14:00`, `98:12:00`. **No se puede parsear como hora del día.** Hay que parsear `H+:MM:SS` con horas sin tope y construir un `timedelta`. |
| 4 | **`finalizo` sin tilde** | Es literalmente `finalizo`, no `finalizó`. |
| 5 | **`Irrigacion` sin tilde** | Literal. |
| 6 | **Mayúsculas inconsistentes** | El mismo bloque aparece como `6252O` y como `6754o`, `7253o`, `6002p`. **Normalizar a mayúsculas siempre.** |
| 7 | **Paréntesis en el nombre** | `impu+reimpu (INVIERNO)` — el nombre del programa puede contener paréntesis, signos `+` y espacios. |
| 8 | **Flujo esperado = 0** | `Caudal: 48,3 m³/h Flujo Expectativo 0,0 m³/h`. **Nunca dividir por el flujo esperado sin verificar que sea > 0.** |
| 9 | **Timestamps idénticos** | Dos eventos distintos con exactamente `46213.63125`. El orden de desempate debe ser estable (usar el índice de fila original). |

### 3.4 Expresiones regulares

```python
import re

PATRON_EVENTO = re.compile(
    r"^Programa de Irrigacion\s+"
    r"(?P<programa>.+?)\s+"
    r"(?P<estado>inicio|finalizo)\.\s*"
    r"Agua Restante:\s*(?P<restante>\d+:\d{2}:\d{2})"
    r"(?:\.\s*Caudal:\s*(?P<caudal>[\d.,]+)\s*(?:m³/h)?\s*"
    r"Flujo Expectativo\s*(?P<flujo_esperado>[\d.,]+)\s*(?:m³/h)?)?"
    r"\s*$"
)

# Un programa es un BLOQUE si su nombre calza este patrón: "625 6252O"
PATRON_BLOQUE = re.compile(r"^(?P<sector>\d{3})\s+(?P<bloque>\d{4}[OP])$", re.IGNORECASE)
```

Notas:
- `(?P<programa>.+?)` es no-codicioso y funciona porque ` inicio.` / ` finalizo.` solo
  aparecen en esa posición.
- Todo evento que **no** calce `PATRON_EVENTO` va a **cuarentena** (§5.4). Nunca se descarta en silencio.

### 3.5 Parseo de duraciones y números

```python
def parsear_duracion(txt: str) -> timedelta:
    """'99:00:00' -> timedelta(hours=99). Soporta horas sin tope."""
    h, m, s = txt.split(":")
    return timedelta(hours=int(h), minutes=int(m), seconds=int(s))

def parsear_numero(txt: str | None) -> float | None:
    """'79,1' -> 79.1 ; '0,00' -> 0.0 ; None -> None"""
    if txt is None or txt.strip() == "":
        return None
    return float(txt.strip().replace(",", "."))
```

---

## 4. El descubrimiento crítico: cómo medir horas regadas

### 4.1 `Agua Restante` es un contador regresivo

Verificado contra el archivo real. El bloque `675 6754o`:

```
inicio    Agua Restante: 3:17:27    (t = 46212.9372569444)
finalizo  Agua Restante: 0:00:00    (t = 46213.0743750000)
```

Diferencia de timestamps = `0.1371180556` días = **3,29083 h = 3:17:27**. Coincide
exactamente con el agua consumida. Confirma que el campo es *tiempo de riego pendiente*.

### 4.2 ⛔ El tiempo de reloj NO sirve para medir horas regadas

Este es **el error más importante que hay que evitar**. El programa queda "abierto"
mientras espera turno o presión de agua, pero el contador regresivo **no corre** durante
esa espera. Casos reales del archivo:

| Bloque | Restante inicio | Restante fin | **Horas reales** | Horas de reloj | Error si se usa reloj |
|---|---|---|---|---|---|
| `700 7001o` | 2:00:00 | 0:22:50 | **1:37:10** | 7:38:04 | **+371%** |
| `750 7503o` | 2:30:00 | 1:57:42 | **0:32:18** | 6:03:14 | **+1024%** |

**Regla obligatoria:**

```
horas_reales = Agua Restante(inicio) − Agua Restante(finalizo)
```

Calculada **siempre dentro de un mismo ciclo**, nunca entre ciclos distintos (§6.3).

### 4.3 Riego completo vs. incompleto

```
completo  ⟺  Agua Restante(finalizo) == 0:00:00
```

Si finalizó con tiempo pendiente, el riego se cortó. Por decisión del usuario:
**se marca en rojo**, se registra igual con sus horas reales, y **no se descarta**.

---

## 5. Clasificación de programas

### 5.1 Las tres categorías

| Categoría | Cómo se identifica | Destino |
|---|---|---|
| **BLOQUE** | Calza `PATRON_BLOQUE` (`625 6252O`) | Tabla principal de riegos |
| **ORNAMENTAL** | Nombre en el catálogo de ornamentales | Tabla principal (filas separadas) |
| **IMPULSIÓN** | Nombre en el catálogo de impulsión | **Módulo aparte** (§8) |
| **NO CLASIFICADO** | Cualquier otro | **Cuarentena** (§5.4) |

### 5.2 ⚠️ La clasificación va por catálogo de nombres, NUNCA por comportamiento

Es tentador clasificar por patrón de comportamiento ("lo que cicla cada 15 min es ruido").
**Eso es incorrecto y produciría pérdida de datos reales.**

Contraejemplo verificado: `ornamentales reimpulsion` cicla exactamente igual que la
impulsión (arranca y para cada ~13 minutos, decenas de veces al día), **pero sí se
registra en la planilla de seguimiento** (fila 53: *"ornamentales Reimpulsion"*).
Si se clasificara por comportamiento, se descartaría un dato válido.

### 5.3 Catálogos iniciales

```jsonc
// config/programas.json
{
  "impulsion": [
    "pozo",
    "impu+reimpu (INVIERNO)"
  ],
  "ornamentales": [
    "ornamentales reimpulsion",
    "ornamentales oficina"
  ]
}
```

Notas:
- `impu+reimpu (INVIERNO)` sugiere que existe una variante de verano (¿`(VERANO)`?).
  **Hacer el match tolerante** o dejarlo caer a cuarentena para que el usuario lo agregue.
- `ornamentales oficina` está en la planilla (fila 52) pero **no aparece en el informe
  de muestra**. El nombre exacto que usa el ICC está por confirmar.
- La comparación de nombres debe ser **case-insensitive y con espacios normalizados**.

### 5.4 Cuarentena — regla de oro

> **Ningún evento se descarta en silencio. Jamás.**

Todo evento que no calce el regex, o cuyo programa no esté en ningún catálogo, va a una
tabla de **"No clasificados"** visible en la UI, con su texto original y número de fila.

Razón: el formato del texto del ICC es un contrato implícito que puede cambiar con una
actualización del sistema. Si la app descarta lo desconocido en silencio, un cambio de
formato produce datos incompletos **sin que nadie se entere**. La cuarentena convierte
ese riesgo en un aviso visible, y además es el mecanismo por el cual el catálogo crece:
el usuario ve el programa nuevo y lo clasifica.

---

## 6. Algoritmo de pareo inicio → finalizo

### 6.1 Definición de jornada

El informe de muestra abarca desde `2026-07-09 22:21` hasta `2026-07-10 16:27`.
**La jornada de riego es nocturna y cruza la medianoche.** Un día calendario partiría
riegos por la mitad.

**Regla:** un ciclo pertenece a la jornada de la **fecha de su evento `inicio`**, con una
**hora de corte configurable** (sugerido: 20:00). Los eventos posteriores a la hora de
corte pertenecen a la jornada del día siguiente.

```jsonc
// config/ajustes.json
{ "hora_corte_jornada": "20:00" }
```

Debe ser configurable porque la hora de inicio de riego varía por temporada.

### 6.2 ⚠️ Un mismo programa emite MÚLTIPLES `inicio` sin `finalizo` intermedio

Caso real verificado — el bloque `650 6501o` en el archivo de muestra:

```
fila 16  inicio    Agua Restante: 2:00:00
fila 36  inicio    Agua Restante: 2:00:00
fila 50  inicio    Agua Restante: 2:00:00
fila 64  inicio    Agua Restante: 2:00:00
fila 77  finalizo  Agua Restante: 0:00:00   Caudal: 62,2  Esperado: 59,9
```

Cuatro `inicio`, un solo `finalizo`. Lo mismo con `600 6002p` (3 `inicio`, 1 `finalizo`).
El contador no se movió entre ellos (siempre `2:00:00`), o sea son **re-anuncios del
mismo ciclo**, no riegos distintos.

**Regla de consolidación:** `inicio` consecutivos del mismo programa sin `finalizo`
intermedio se consolidan en **un solo ciclo**, usando:
- **timestamp del PRIMER `inicio`**
- **el MAYOR `Agua Restante`** de todos ellos

Si esto se implementa mal, `6501o` aparecería como 4 riegos en vez de 1. Es el bug más
probable de esta app.

### 6.3 ⚠️ El contador se RESETEA entre ciclos

Caso real, programa `pozo`:

```
inicio    Agua Restante: 31:14:00
finalizo  Agua Restante: 31:12:00
inicio    Agua Restante: 99:00:00   ← subió, no bajó: recarga/reset
```

El `Agua Restante` **puede aumentar** entre un `finalizo` y el `inicio` siguiente.
Por eso las horas se calculan **solo dentro de un ciclo cerrado**. Un delta calculado
entre ciclos da resultados sin sentido (negativos o enormes).

Cuando `Restante(inicio) > Restante(finalizo anterior)`, es un **evento de recarga** y
conviene registrarlo como tal en el módulo de impulsión (§8).

### 6.4 Pseudocódigo

```
ordenar eventos por (timestamp, indice_fila_original)   # desempate estable
abiertos = {}          # programa -> ciclo abierto
ciclos  = []

para cada evento:
    si estado == "inicio":
        si programa ya está en abiertos:
            # §6.2 consolidar re-anuncio
            abiertos[programa].restante_inicio = max(actual, nuevo)
            abiertos[programa].reanuncios += 1
        si no:
            abiertos[programa] = nuevo ciclo(t_inicio, restante_inicio)

    si estado == "finalizo":
        si programa está en abiertos:
            cerrar ciclo:
                horas_reales     = restante_inicio − restante_fin      # §4.2
                completo         = (restante_fin == 0)
                caudal, esperado = del evento
            ciclos.append(ciclo); borrar de abiertos
        si no:
            # finalizo huérfano: el informe empieza a mitad de un riego
            ciclos.append(ciclo_huerfano(sin_inicio=True))   → marcar, no descartar

al terminar:
    para cada ciclo aún en abiertos:
        # inicio huérfano: el informe corta antes del fin del riego
        ciclos.append(ciclo_huerfano(sin_fin=True))          → marcar, no descartar
```

### 6.5 Ciclos huérfanos

Ocurren siempre que el informe se descarga a mitad de una jornada — que es lo normal.
Un `inicio` sin `finalizo` **no es un error**: es un riego en curso, o un riego cuyo
cierre quedó en el informe del día siguiente.

Tratamiento: registrar con `estado = "SIN CIERRE"`, horas reales `null`, marcar en la UI
en un color distinto al rojo de "incompleto" (son cosas diferentes: incompleto = se cortó;
sin cierre = no sabemos). **Nunca descartar.**

---

## 7. Catálogo de bloques (extraído de los Excel reales)

46 bloques. La **tasa del emisor** se extrajo de las fórmulas de la columna `S` de la hoja
`semana8 real` (venían codificadas como `=2.66*2.5`, donde el primer factor es la tasa y
el segundo las horas nominales).

| Bloque | Sector | Orientación | Tasa (mm/h) | | Bloque | Sector | Orientación | Tasa (mm/h) |
|---|---|---|---|---|---|---|---|---|
| 6001P | 600 | Poniente | 2.66 | | 6751O | 675 | Oriente | 2.66 |
| 6002P | 600 | Poniente | **1.99** | | 6752O | 675 | Oriente | 2.66 |
| 6003P | 600 | Poniente | 2.66 | | 6753O | 675 | Oriente | 2.66 |
| 6004P | 600 | Poniente | 2.66 | | 6754O | 675 | Oriente | 2.66 |
| 6005P | 600 | Poniente | 2.66 | | 6751P | 675 | Poniente | 2.66 |
| 6006P | 600 | Poniente | **2.22** | | 6752P | 675 | Poniente | 2.66 |
| 6251O | 625 | Oriente | **1.77** | | 6753P | 675 | Poniente | 2.66 |
| 6252O | 625 | Oriente | **2.22** | | 7001O | 700 | Oriente | 2.66 |
| 6253O | 625 | Oriente | 2.66 | | 7002O | 700 | Oriente | 2.66 |
| 6254O | 625 | Oriente | 2.66 | | 7003O | 700 | Oriente | **1.99** |
| 6251P | 625 | Poniente | 2.66 | | 7004O | 700 | Oriente | 2.66 |
| 6252P | 625 | Poniente | 2.66 | | 7005O | 700 | Oriente | 2.66 |
| 6253P | 625 | Poniente | 2.66 | | 7251P | 725 | Poniente | 2.66 |
| 6254P | 625 | Poniente | 2.66 | | 7252P | 725 | Poniente | 2.66 |
| 6501O | 650 | Oriente | 2.66 | | 7253P | 725 | Poniente | 2.66 |
| 6502O | 650 | Oriente | 2.66 | | 7254P | 725 | Poniente | 2.66 |
| 6503O | 650 | Oriente | 2.66 | | 7251O | 725 | Oriente | 2.66 |
| 6504O | 650 | Oriente | 2.66 | | 7252O | 725 | Oriente | 2.66 |
| 6505O | 650 | Oriente | 2.66 | | 7253O | 725 | Oriente | 2.66 |
| 6501P | 650 | Poniente | 2.66 | | 7254O | 725 | Oriente | 2.66 |
| 6502P | 650 | Poniente | 2.66 | | 7501O | 750 | Oriente | 2.66 |
| 6503P | 650 | Poniente | 2.66 | | 7502O | 750 | Oriente | 2.66 |
| | | | | | 7503O | 750 | Oriente | 2.66 |
| | | | | | 7504O | 750 | Oriente | 2.66 |

Más 2 filas de ornamentales: `ornamentales Oficina`, `ornamentales Reimpulsion`.

### 7.1 ⚠️ Las horas nominales NO son constantes — son de configuración

Verificado comparando hojas del mismo libro:

| Hoja | Horas nominales predominantes |
|---|---|
| `Semana 01` | 2 h |
| `semana8 real` | 2,5 h |
| `Semana 32` | 2 h |

La **tasa del emisor se mantiene fija** por bloque en todas las semanas; **las horas
nominales cambian con la temporada**. Por lo tanto:

- `tasa_mm_h` → propiedad del bloque, en `config/bloques.json`.
- `horas_nominales` → parámetro de temporada, editable desde la UI, con posibilidad de
  override por bloque.

**No hardcodear las horas nominales.** Es el error de diseño que ya existe en el Excel.

```jsonc
// config/bloques.json
{
  "horas_nominales_default": 2.5,
  "bloques": [
    { "codigo": "6001P", "sector": "600", "orientacion": "P", "tasa_mm_h": 2.66 },
    { "codigo": "6002P", "sector": "600", "orientacion": "P", "tasa_mm_h": 1.99 },
    { "codigo": "6251O", "sector": "625", "orientacion": "O", "tasa_mm_h": 1.77,
      "horas_nominales": 3.0 }
    // ... 43 más
  ]
}
```

### 7.2 Cómo la planilla calcula la reposición (contexto, etapa 2)

Fórmulas descifradas de la hoja `Semana 32`:

| Col | Fórmula | Significado |
|---|---|---|
| K:Q | *manual* | Horas de riego por bloque por día ← **esto es lo que la app va a llenar** |
| R | `=COUNT(K:Q)` | Días regados en la semana |
| S | `=2.66*2.5` | mm por riego = tasa × horas |
| T | `=(S*R)+$S$3` | mm totales = riego + precipitación |
| U | `=7*$R$3` | Demanda = 7 días × ETo promedio |
| V | `=T*100/U` | **% de reposición** |
| A / B | `=A+15` | Último / próximo riego largo (ciclo 15 días) |

Donde `R3 = AVERAGE(K4:Q4)` es el **ETo promedio semanal** (viene de DropControl) y
`S3 = SUM(K5:Q5)` la precipitación semanal.

**Nota importante:** la fórmula `S*R` asume que todos los riegos duraron lo mismo. Si el
lunes regó 2,5 h y el jueves 6 h, el resultado es incorrecto. **Ustedes ya lo corrigieron**:
en la hoja `Semana 24` la fórmula es `=Q*R` donde `Q` = horas acumuladas de la semana y
`R` = tasa del emisor. Ese es el criterio correcto y el que la app debe usar:

```
mm_aplicados = Σ(horas_reales) × tasa_emisor + precipitación
```

---

## 8. Módulo de impulsión (requerido, separado)

El usuario pidió explícitamente vigilar la impulsión **aparte**. Programas involucrados:
`pozo`, `impu+reimpu (INVIERNO)`.

Características observadas en la muestra:
- `impu+reimpu (INVIERNO)`: ~130 eventos en 2 días. Ciclos de 10–15 minutos, continuos.
  Contador desde `99:00:00` bajando a `87:06:00`.
- `pozo`: contador `31:14:00`, luego recarga a `99:00:00`, cierra en `80:57:00`.
- Caudal siempre `0,00` y flujo esperado `0,00` en estos programas → **no se puede
  calcular desviación de caudal**. No intentarlo.

**Métricas a producir:**
- Horas de bombeo acumuladas por jornada.
- Número de ciclos por jornada.
- Agua restante al inicio y al cierre de la jornada.
- **Eventos de recarga** (cuando el contador sube — §6.3): fecha, hora, valor previo, valor nuevo.
- Tasa de consumo (h de bombeo / h de jornada) → indicador de disponibilidad del pozo.

---

## 9. Salida requerida

### 9.1 Tabla principal — riego diario por bloque

Una fila por bloque por jornada:

| Campo | Tipo | Origen |
|---|---|---|
| `jornada` | fecha | §6.1 |
| `sector` | texto | del código de bloque |
| `bloque` | texto | normalizado a mayúsculas |
| `orientacion` | O / P | del código |
| `n_ciclos` | int | ciclos cerrados en la jornada |
| `horas_reales` | float | Σ horas de todos los ciclos (§4.2) |
| `horas_nominales` | float | de configuración (§7.1) |
| `delta_horas` | float | `horas_reales − horas_nominales` ← **control de caseteros** |
| `cumplimiento_pct` | float | `horas_reales × 100 / horas_nominales` |
| `completo` | bool | todos los ciclos cerraron en `0:00:00` |
| `restante_final` | duración | agua pendiente al cierre |
| `caudal_prom` | float | promedio ponderado por horas de los ciclos |
| `flujo_esperado` | float | del último ciclo con valor > 0 |
| `desv_caudal_pct` | float | `(caudal − esperado) × 100 / esperado`, **solo si esperado > 0** |
| `mm_aplicados` | float | `horas_reales × tasa_emisor` |
| `estado` | enum | `OK` / `INCOMPLETO` / `SIN CIERRE` / `NO REGADO` |
| `observaciones` | texto | re-anuncios consolidados, huérfanos, etc. |

### 9.2 Código de colores en la UI

| Estado | Color | Condición |
|---|---|---|
| OK | normal | completo y `cumplimiento_pct >= 90` |
| **INCOMPLETO** | **rojo** | `restante_final > 0` — *requerimiento explícito del usuario* |
| SIN CIERRE | ámbar | ciclo huérfano (§6.5) |
| Caudal anómalo | rojo en la celda de caudal | `desv_caudal_pct < −15%` (umbral configurable) |
| NO REGADO | gris | bloque del catálogo sin eventos en la jornada |

⚠️ **Los bloques sin eventos deben aparecer igual**, en gris. Un bloque que no regó es
información tan importante como uno que sí regó, y si no aparece nadie lo nota.

### 9.3 Vistas adicionales

- **No clasificados** (cuarentena, §5.4) — con contador visible; si es > 0, avisar.
- **Impulsión** (§8).
- **Detalle de ciclos** — al hacer clic en un bloque, ver sus ciclos individuales con
  timestamps. Indispensable para auditar y para depurar.

### 9.4 Exportación

- **CSV / Excel** de la tabla diaria (uso inmediato).
- **Grilla bloque × día** en el formato de la planilla semanal (etapa 2).

---

## 10. Stack recomendado

### 10.1 Decisión

**Python 3.12 + PySide6 (Qt) + PyInstaller.**

| Componente | Elección | Por qué |
|---|---|---|
| Lenguaje | Python 3.12 | Mejor ecosistema para Excel del mercado. |
| Lectura `.xls` | `xlrd >= 2.0` | Soporta exactamente `.xls` BIFF, que es lo que entrega el ICC. |
| Lectura/escritura `.xlsx` | `openpyxl` | Para la planilla semanal (etapa 2). |
| Datos | `pandas` | Agrupaciones y pivotes. |
| UI | **PySide6** | `QTableView` con colores por celda resuelve el requisito de "marcado en rojo" nativamente. Licencia LGPL (apta para uso comercial interno). Escala bien cuando se agreguen módulos. |
| Empaquetado | **PyInstaller** | Genera el `.exe`. |
| Tests | `pytest` | Ver §12. |

**Alternativa descartada:** C#/.NET WinForms produce un `.exe` más liviano y nativo, pero
el manejo de Excel es considerablemente más engorroso y el desarrollo más lento. No
compensa para una herramienta interna.

**Alternativa descartada:** Tkinter. Exe más pequeño, pero construir una grilla con
formato condicional es trabajo manual y envejece mal cuando la app crece — y esta app
está declarada como escalable.

### 10.2 ⚠️ Advertencia sobre el `.exe`

**Usar `--onedir`, no `--onefile`.** Motivos prácticos en entorno corporativo:

1. Los ejecutables `--onefile` de PyInstaller se autoextraen en `%TEMP%` al arrancar,
   comportamiento que **el antivirus corporativo suele bloquear o poner en cuarentena**.
   Es la causa #1 de que estas herramientas "no funcionen en el computador del usuario".
2. `--onedir` arranca mucho más rápido (no descomprime en cada ejecución).
3. Permite editar los `config/*.json` sin recompilar.

Distribuir la carpeta completa en una ruta de red o en OneDrive. Si más adelante se
requiere un único archivo, evaluar firma de código con la gente de TI.

### 10.3 Estructura del proyecto

Separación estricta entre lógica y UI: el `core` no importa nada de PySide6. Eso permite
testear todo sin levantar interfaz, y reutilizarlo después desde un script, un servicio o
Power BI sin reescribir nada.

```
riegos-icc/
├─ core/                      # SIN dependencias de UI
│  ├─ modelo.py               # dataclasses: Evento, Ciclo, RiegoDiario
│  ├─ lector_icc.py           # .xls -> lista de Evento crudo
│  ├─ parser_eventos.py       # regex, normalización, clasificación (§3, §5)
│  ├─ pareador.py             # inicio -> finalizo, consolidación (§6)
│  ├─ agregador.py            # ciclos -> RiegoDiario por bloque (§9.1)
│  ├─ impulsion.py            # módulo aparte (§8)
│  ├─ catalogo.py             # carga config/bloques.json y programas.json
│  └─ exportador.py           # CSV / Excel
├─ ui/
│  ├─ ventana_principal.py
│  ├─ tabla_riegos.py         # QTableView + colores (§9.2)
│  ├─ vista_impulsion.py
│  ├─ vista_cuarentena.py
│  └─ dialogo_config.py       # editar horas nominales, umbrales
├─ config/
│  ├─ bloques.json            # 46 bloques + tasas (§7)
│  ├─ programas.json          # catálogos impulsión/ornamentales (§5.3)
│  └─ ajustes.json            # hora de corte, umbrales
├─ tests/
│  ├─ fixtures/informe_muestra.xls
│  ├─ test_parser.py
│  ├─ test_pareador.py        # ← los casos de §6.2 y §6.3 son obligatorios
│  └─ test_agregador.py
├─ main.py
├─ requirements.txt
└─ build.ps1                  # PyInstaller --onedir
```

### 10.4 Principios para que escale

1. **`core` puro.** Sin imports de UI, sin `print`, sin rutas absolutas. Es la inversión
   que permite agregar módulos después sin reescribir.
2. **Todo lo que sea criterio agronómico va a JSON**, no al código: tasas, horas
   nominales, umbrales, catálogos, hora de corte. El usuario debe poder ajustarlos sin
   recompilar el `.exe`.
3. **Persistir los ciclos parseados** (SQLite local, `datos.db`). Permite acumular
   historial, comparar jornadas y alimentar la planilla semanal desde varios informes
   diarios. Sin esto, la etapa 2 obliga a rehacer arquitectura.
4. **Logging a archivo** con nivel configurable. Cuando el usuario reporte "un número
   raro", el log es lo único que permite reconstruir qué pasó.
5. **Versionar el formato de entrada.** Si el ICC cambia el texto de sus eventos, la
   cuarentena lo detecta; el log dice cuándo empezó.

---

## 11. Datos de prueba con resultados esperados

Extraídos del archivo `informe icc (reporte de riego).xls` adjunto.
**Jornada: 2026-07-09 22:21 → 2026-07-10 16:27.**

### 11.1 Conteos globales

| Métrica | Valor esperado |
|---|---|
| Filas de datos leídas | 197 |
| Eventos que calzan el regex | 197 |
| Eventos de BLOQUE | 48 |
| Eventos de IMPULSIÓN (`pozo` + `impu+reimpu`) | ~131 |
| Eventos ORNAMENTAL (`ornamentales reimpulsion`) | ~18 |
| Bloques distintos con actividad | 14 |
| No clasificados | 0 |

### 11.2 Resultado esperado por bloque

| Bloque | Ciclos | Restante inicio | Restante fin | **Horas reales** | Estado | Caudal | Esperado | Desv. |
|---|---|---|---|---|---|---|---|---|
| 6252O | 1 | 0:37:24 | 0:00:00 | **0.6233** | OK | 79.1 | 88.2 | −10.3% |
| 6754O | 1 | 3:17:27 | 0:00:00 | **3.2908** | OK | 48.3 | 0.0 | *n/d* |
| 7253O | 1 | 2:30:00 | 0:00:00 | **2.5000** | OK | 34.5 | 39.1 | −11.8% |
| 6254O | 1 | 2:00:00 | 0:00:00 | **2.0000** | OK | 76.0 | 86.3 | −11.9% |
| 6501O | 1 ⚠️ | 2:00:00 | 0:00:00 | **2.0000** | OK | 62.2 | 59.9 | +3.8% |
| 6002P | 1 ⚠️ | 2:00:00 | 0:00:00 | **2.0000** | OK | 41.4 | 0.0 | *n/d* |
| 7251O | 1 | 2:00:00 | 0:00:00 | **2.0000** | OK | 45.7 | 40.6 | +12.6% |
| 6751P | 1 | 2:00:00 | 0:00:00 | **2.0000** | OK | 56.3 | 0.0 | *n/d* |
| 6252P | 1 | 2:00:00 | 0:00:00 | **2.0000** | OK | 61.0 | 62.2 | −1.9% |
| 6505O | 1 | 2:00:00 | 0:00:00 | **2.0000** | OK | 39.9 | 39.9 | 0.0% |
| **7001O** | 1 | 2:00:00 | **0:22:50** | **1.6194** | 🔴 INCOMPLETO | 35.27 | 42.47 | −17.0% |
| **7503O** | **2** | 2:30:00 | **0:37:37** | **1.8731** | 🔴 INCOMPLETO | 19.4 | 0.0 | *n/d* |
| **6751O** | 1 | 2:00:00 | **1:45:39** | **0.2392** | 🔴 INCOMPLETO | 52.2 | 0.0 | *n/d* |
| **7252O** | 1 | 2:00:00 | **0:55:48** | **1.0700** | 🔴 INCOMPLETO | 26.0 | 26.0 | 0.0% |

⚠️ = **caso de consolidación de re-anuncios (§6.2)**. `6501O` tiene 4 eventos `inicio` y
`6002P` tiene 3; ambos deben producir **exactamente 1 ciclo**. Si el resultado da 4 o 3
ciclos, el pareador está mal.

**Detalle de `7503O`** (único bloque con 2 ciclos reales — riego cortado y reanudado):

| Ciclo | Restante inicio | Restante fin | Horas |
|---|---|---|---|
| 1 | 2:30:00 | 1:57:42 | 0.5383 (0:32:18) |
| 2 | 1:57:42 | 0:37:37 | 1.3347 (1:20:05) |
| **Total** | | | **1.8731** |

### 11.3 Casos de test obligatorios

```python
def test_agua_restante_no_es_tiempo_de_reloj():
    """7001O: reloj 7:38 vs. real 1:37:10. Ver §4.2."""
    r = procesar(FIXTURE)["7001O"]
    assert round(r.horas_reales, 4) == 1.6194     # NO 7.63

def test_consolida_reanuncios_de_inicio():
    """6501O emite 4 'inicio' y 1 'finalizo' = 1 ciclo. Ver §6.2."""
    r = procesar(FIXTURE)["6501O"]
    assert r.n_ciclos == 1
    assert r.horas_reales == 2.0

def test_bloque_cortado_y_reanudado():
    """7503O: 2 ciclos que suman 1.8731 h. Ver §11.2."""
    r = procesar(FIXTURE)["7503O"]
    assert r.n_ciclos == 2
    assert round(r.horas_reales, 4) == 1.8731
    assert r.estado == "INCOMPLETO"

def test_no_divide_por_flujo_esperado_cero():
    """6754O tiene Flujo Expectativo 0,0. Ver §3.3 trampa 8."""
    r = procesar(FIXTURE)["6754O"]
    assert r.desv_caudal_pct is None

def test_horas_mayores_a_24():
    """'99:00:00' debe parsear a timedelta(hours=99). Ver §3.3 trampa 3."""
    assert parsear_duracion("99:00:00") == timedelta(hours=99)

def test_normaliza_mayusculas():
    """El ICC escribe '6754o' y '6252O' indistintamente. Ver §3.3 trampa 6."""
    assert "6754O" in procesar(FIXTURE)
    assert "6754o" not in procesar(FIXTURE)

def test_unidad_m3h_opcional():
    """'Caudal: 0,00 Flujo Expectativo 0,00' viene sin unidades. Ver §3.3 trampa 2."""
    ev = parsear_evento("Programa de Irrigacion pozo finalizo. "
                        "Agua Restante: 31:12:00. Caudal: 0,00 Flujo Expectativo 0,00")
    assert ev.caudal == 0.0

def test_nada_se_descarta_en_silencio():
    """Ver §5.4."""
    res = procesar(FIXTURE)
    assert res.eventos_leidos == res.eventos_clasificados + len(res.cuarentena)
```

---

## 12. Roadmap

| Etapa | Alcance | Estado |
|---|---|---|
| **1** | **Parser + tabla diaria + colores + export CSV/Excel + módulo impulsión** | ← esta sesión |
| 2 | Persistencia SQLite; acumular varios informes; generar la grilla semanal bloque × día en el formato de la planilla | siguiente |
| 3 | Integrar ETo de DropControl; calcular `% reposición` dentro de la app | pendiente |
| 4 | Alertas agronómicas: caudal bajo recurrente (obstrucción/rotura), bloques con reposición bajo umbral, riego largo vencido (>15 días) | pendiente |
| 5 | Reporte de cumplimiento por casetero (`delta_horas` agregado por período) | pendiente |
| 6 | Publicar a SharePoint / Power BI si se requiere visibilidad para terceros | evaluar |

---

## 13. Preguntas abiertas

No bloquean la etapa 1. Resolverlas con el usuario cuando aparezcan:

1. **Nombre exacto en ICC de "ornamentales Oficina".** Existe en la planilla (fila 52)
   pero no aparece en el informe de muestra. Caerá en cuarentena → agregar al catálogo.
2. **¿Existe `impu+reimpu (VERANO)`?** El `(INVIERNO)` sugiere una variante estacional.
   También caerá en cuarentena.
3. **Hora de corte de jornada.** Se propone 20:00. Validar con operaciones.
4. **Umbral de desviación de caudal.** Se propone −15%. Es un criterio agronómico que
   debe definir el usuario.
5. **¿Cómo se cuenta un riego incompleto en `COUNT(K:Q)` de la planilla?** El usuario
   pidió "marcado en rojo" para la app. Para la etapa 2 hay que decidir si además cuenta
   como día regado, medio día, o no cuenta.
6. **Contenido de la columna `Falla`.** Vacía en la muestra. Conseguir un informe que
   traiga fallas para conocer su formato.

---

## 14. Resumen de lo que NO se debe hacer

Cada punto corresponde a un error concreto, verificado contra los datos reales:

1. ❌ **Calcular horas como `timestamp_fin − timestamp_inicio`.** Error de hasta 1024%. Usar el delta de `Agua Restante`. (§4.2)
2. ❌ **Tratar múltiples `inicio` seguidos como riegos distintos.** `6501O` daría 4 riegos en vez de 1. (§6.2)
3. ❌ **Clasificar programas por su comportamiento en vez de por su nombre.** Descartaría `ornamentales reimpulsion`, que sí es un dato válido. (§5.2)
4. ❌ **Descartar en silencio lo que no se entiende.** Todo lo desconocido va a cuarentena visible. (§5.4)
5. ❌ **Dividir por `Flujo Expectativo` sin verificar que sea > 0.** Cuatro bloques de la muestra lo traen en 0. (§3.3)
6. ❌ **Parsear `Agua Restante` como hora del día.** Hay valores de `99:00:00`. (§3.3)
7. ❌ **Hardcodear las horas nominales.** Cambian por temporada; la tasa del emisor no. (§7.1)
8. ❌ **Asumir que el contador siempre baja.** `pozo` sube de `31:14` a `99:00` (recarga). (§6.3)
9. ❌ **Usar `--onefile` en PyInstaller.** Lo bloquea el antivirus corporativo. (§10.2)
10. ❌ **Ocultar los bloques que no regaron.** Un bloque sin riego es información crítica. (§9.2)
11. ❌ **Leer la hoja del `.xls` por nombre.** Es autogenerado y variable (`tmp4587`). Usar índice 0. (§3.1)
12. ❌ **Mezclar lógica y UI.** El `core` no debe importar PySide6. (§10.4)
