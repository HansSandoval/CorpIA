"""Parseo y clasificación del campo `Evento` del informe ICC.

Cada trampa documentada en la especificación original (`riegos-icc/ESPECIFICACION-
APP-RIEGOS.md`, §3.3) tiene su contramedida marcada con [Tn]; siguen vigentes acá
sin cambios, porque el formato del `.xls` del ICC no cambia entre plantas.

Lo que SÍ cambia respecto de `riegos-icc/core/parser_eventos.py` es
`clasificar()`: antes decidía "esto es un bloque" con un regex fijo
(`PATRON_BLOQUE`); ahora usa `catalogo.patron_unidad`, configurable por planta
(ver `ARQUITECTURA.md`, decisión 3). El valor por defecto de ese patrón es
exactamente el regex de antes, así que una planta que no configura nada se
comporta igual que `riegos-icc`.
"""
from __future__ import annotations

import re
from datetime import datetime, timedelta

from ..dominio.entidades import (
    AN_CLASIF_TOLERANTE,
    IMPULSION,
    NO_CLASIFICADO,
    ORNAMENTAL,
    UNIDAD_RIEGO,
    Evento,
)

# [T4] `finalizo` sin tilde  ·  [T5] `Irrigacion` sin tilde  ·  [T7] paréntesis y `+`
# en el nombre  ·  [T2] `m³/h` opcional  ·  [T1] decimal con coma
PATRON_EVENTO = re.compile(
    r"^Programa de Irrigacion\s+"
    r"(?P<programa>.+?)\s+"
    r"(?P<estado>inicio|finalizo)\.\s*"
    r"Agua Restante:\s*(?P<restante>\d+:\d{2}:\d{2})"
    r"(?:\.\s*Caudal:\s*(?P<caudal>[\d.,]+)\s*(?:m³/h)?\s*"
    r"Flujo Expectativo\s*(?P<flujo_esperado>[\d.,]+)\s*(?:m³/h)?)?"
    r"\s*$"
)

# Para el match tolerante: "impu+reimpu (INVIERNO)" -> "impu+reimpu"
_PARENTESIS_FINAL = re.compile(r"\s*\([^)]*\)\s*$")


def normalizar(texto: str) -> str:
    """Espacios colapsados + mayúsculas. [T6]"""
    return re.sub(r"\s+", " ", (texto or "").strip()).upper()


def base_sin_parentesis(texto: str) -> str:
    """'impu+reimpu (INVIERNO)' -> 'IMPU+REIMPU'. Permite tolerar (VERANO)."""
    return normalizar(_PARENTESIS_FINAL.sub("", texto or ""))


def parsear_duracion(txt: str) -> timedelta:
    """'99:00:00' -> timedelta(hours=99).

    [T3] Horas SIN tope: `Agua Restante` no es una hora del día, es un contador
    regresivo que llega a 99:00:00. Parsearlo con `datetime.strptime` revienta.
    """
    h, m, s = txt.split(":")
    return timedelta(hours=int(h), minutes=int(m), seconds=int(s))


def parsear_numero(txt: str | None) -> float | None:
    """'79,1' -> 79.1  ·  '0,00' -> 0.0  ·  None -> None.

    [T1] Decimal con coma. El informe no trae separador de miles, pero si algún
    día lo trae ('1.234,5'), el punto se interpreta como miles.
    """
    if txt is None:
        return None
    t = txt.strip()
    if not t:
        return None
    if "," in t and "." in t:
        t = t.replace(".", "")
    t = t.replace(",", ".")
    try:
        return float(t)
    except ValueError:
        return None


def fmt(n, dec: int = 2, coma: bool = True) -> str:
    """Número -> texto en formato chileno. Vive aquí para que lo compartan el
    agregador, la UI y los exportadores sin duplicarse."""
    if n is None:
        return ""
    s = f"{n:.{dec}f}"
    return s.replace(".", ",") if coma else s


def redondear_medio_paso(valor: float) -> float:
    """Redondea a la media unidad más cercana, con el criterio del usuario:

        ,1  ,2            -> baja al entero  (8,1 / 8,2 -> 8,0)
        ,3  ,4  ,5  ,6     -> al medio        (8,3.. 8,6 -> 8,5)
        ,7  ,8  ,9         -> sube al entero  (8,7.. 8,9 -> 9,0)

    No es el redondeo simétrico habitual: el corte de subida está en ,65 y no en
    ,75. Es deliberado — el criterio es no quedarse corto de agua.
    """
    entero = int(valor // 1)
    dec = round(valor - entero, 6)
    if dec < 0.25:
        return float(entero)
    if dec < 0.65:
        return entero + 0.5
    return float(entero + 1)


def fmt_horas_riego(valor: float | None) -> str:
    """Horas de riego para MOSTRAR: redondeadas a medio paso para leerlas fácil.

    Excepción importante: un riego corto de verdad (12 min = 0,20 h) redondearía
    a 0,00 y la celda diría que no se regó, contradiciendo al pp que sí muestra
    milímetros. En ese caso se muestra el valor real con 2 decimales — mejor un
    número raro que uno que miente.
    """
    if valor is None:
        return ""
    r = redondear_medio_paso(valor)
    if r == 0.0 and valor > 0:
        return fmt(valor, 2)
    return fmt(r, 2)


def parsear_horas(txt: str) -> float | None:
    """Lo que el usuario escribe -> horas decimales.

    Acepta '2,5', '2.5' y también '2:30' o '2:30:00', porque el informe muestra las
    duraciones en ese formato y es lo primero que uno tiende a escribir.
    Devuelve None si el campo queda vacío (= quitar la corrección).
    Lanza ValueError si no se entiende.
    """
    t = (txt or "").strip()
    if not t:
        return None
    if ":" in t:
        partes = t.split(":")
        if len(partes) > 3 or not all(p.strip().isdigit() for p in partes if p.strip()):
            raise ValueError(f"{txt!r} no es una duración válida. Usa 2,5 o 2:30:00.")
        partes += ["0"] * (3 - len(partes))
        h, m, s = (int(p or 0) for p in partes)
        return round(h + m / 60.0 + s / 3600.0, 6)
    try:
        v = float(t.replace(",", "."))
    except ValueError:
        raise ValueError(f"{txt!r} no es un número. Usa 2,5 o 2:30:00.") from None
    if v < 0:
        raise ValueError("Las horas no pueden ser negativas.")
    return round(v, 6)


def formatear_duracion(d: timedelta | None) -> str:
    """timedelta -> 'H:MM:SS', con horas sin tope."""
    if d is None:
        return ""
    total = int(round(d.total_seconds()))
    signo = "-" if total < 0 else ""
    total = abs(total)
    return "%s%d:%02d:%02d" % (signo, total // 3600, (total % 3600) // 60, total % 60)


def rango_jornadas(jornadas) -> str:
    """Las jornadas de un informe, para mostrar arriba sin llenar la pantalla:
    una fecha sola si es una, un rango si son varias — nunca la lista completa.

    Con la jornada como día calendario, un informe histórico de meses trae
    decenas de jornadas; listarlas todas separadas por coma era una pared de
    fechas.
    """
    dias = sorted(j for j in jornadas if j is not None)
    if not dias:
        return "—"
    if len(dias) == 1:
        return dias[0].strftime("%d-%m-%Y")
    return f"{dias[0]:%d-%m-%Y} a {dias[-1]:%d-%m-%Y} ({len(dias)} días)"


def clasificar(programa: str, catalogo) -> tuple[str, str | None, str | None, str | None, str | None]:
    """Devuelve (tipo, unidad, agrupador, orientacion, nota).

    La clasificación va por NOMBRE, nunca por comportamiento (§5.2 de la
    especificación original) — 'ornamentales reimpulsion' cicla igual que la
    impulsión y sin embargo es un dato válido.

    Orden de reglas — todas por nombre, ninguna asume nada por comportamiento:
      1. `catalogo.patron_unidad`: si calza, es una unidad de riego. Es
         configurable por planta; ver `ARQUITECTURA.md` decisión 3.
      2. Nombre exacto (o base sin paréntesis estacional) en los catálogos de
         ornamentales / impulsión.
      3. Prefijo configurado de ornamentales / impulsión.
      4. Si nada de lo anterior calza: NO_CLASIFICADO (cuarentena). Nunca se
         asume en silencio que algo es una unidad de riego (decisión 4).
    """
    prog_norm = normalizar(programa)

    m = catalogo.clasificar_codigo(programa)
    if m:
        codigo = m.group("codigo").upper()          # [T6]
        agrupador = m.groupdict().get("agrupador")
        orientacion = codigo[-1].upper() if codigo and codigo[-1].isalpha() else None
        return UNIDAD_RIEGO, codigo, agrupador, orientacion, None

    if prog_norm in catalogo.ornamentales:
        return ORNAMENTAL, None, None, None, None
    if prog_norm in catalogo.impulsion:
        return IMPULSION, None, None, None, None

    # --- match tolerante: mismo nombre ignorando el paréntesis estacional ------
    base = base_sin_parentesis(programa)
    if base in catalogo.ornamentales_base:
        return ORNAMENTAL, None, None, None, f"clasificado por nombre base '{base}'"
    if base in catalogo.impulsion_base:
        return IMPULSION, None, None, None, f"clasificado por nombre base '{base}'"

    # --- match por prefijo configurado ---------------------------------------
    for pref in catalogo.prefijos_ornamentales:
        if prog_norm.startswith(pref):
            return ORNAMENTAL, None, None, None, f"clasificado por prefijo '{pref}'"
    for pref in catalogo.prefijos_impulsion:
        if prog_norm.startswith(pref):
            return IMPULSION, None, None, None, f"clasificado por prefijo '{pref}'"

    return NO_CLASIFICADO, None, None, None, "programa no está en ningún catálogo"


def parsear_evento(texto: str, catalogo, fila: int = 0,
                   ts: datetime | None = None, falla: str = "",
                   origen: str = "") -> Evento:
    """Texto crudo -> Evento. Nunca lanza: lo que no calza va a cuarentena (§5.4)."""
    ev = Evento(fila=fila, ts=ts, texto=texto or "", falla=falla or "", origen=origen)

    m = PATRON_EVENTO.match((texto or "").strip())
    if not m:
        ev.tipo = NO_CLASIFICADO
        ev.motivo = "el texto no calza el formato conocido de evento ICC"
        return ev

    ev.programa = m.group("programa").strip()
    ev.programa_norm = normalizar(ev.programa)
    ev.estado = m.group("estado")
    ev.restante = parsear_duracion(m.group("restante"))
    ev.caudal = parsear_numero(m.group("caudal"))
    ev.flujo_esperado = parsear_numero(m.group("flujo_esperado"))

    tipo, unidad, agrupador, orient, nota = clasificar(ev.programa, catalogo)
    ev.tipo, ev.unidad, ev.agrupador, ev.orientacion = tipo, unidad, agrupador, orient
    ev.motivo = nota
    return ev


def notas_de_clasificacion(eventos: list[Evento]) -> list[tuple[str, str]]:
    """Programas que se clasificaron con una regla tolerante, para que el usuario
    los confirme y los agregue explícitamente al catálogo (§5.3)."""
    vistos: dict[str, str] = {}
    for e in eventos:
        if e.clasificado and e.motivo and e.programa_norm:
            vistos.setdefault(e.programa_norm, e.motivo)
    return sorted(vistos.items())


__all__ = [
    "AN_CLASIF_TOLERANTE",
    "PATRON_EVENTO",
    "base_sin_parentesis",
    "clasificar",
    "formatear_duracion",
    "normalizar",
    "notas_de_clasificacion",
    "parsear_duracion",
    "parsear_evento",
    "parsear_numero",
    "rango_jornadas",
]
