"""Programación de riegos: cuándo toca el próximo riego de cada unidad.

Distinto de `semanal.py`. Ahí el foco es el pasado: qué se regó y si cuadra con
el ICC. Aquí el foco es el futuro: cuánta agua entrega un riego, cuántos días
de demanda cubre, y cuándo corresponde el siguiente — con vista de varios meses.

No compite con "Programado" de `agregador.py` (eso sigue siendo, siempre, lo que
dice el ICC). El "aporte" de aquí es un supuesto de planificación editable, para
proyectar hacia adelante donde todavía no hay informe.

`horas_sector_poniente` / `horas_sector_oriente` (en `ajustes.json`) son
específicos del layout de esta planta (unidades orientadas poniente/oriente) —
ver `ARQUITECTURA.md`. Una planta que no use esa distinción simplemente no
llena `orientacion` en `unidades.json` y este módulo usa `horas_sector_oriente`
como valor único de respaldo.
"""
from __future__ import annotations

from calendar import monthrange
from dataclasses import dataclass, field
from datetime import date, timedelta

MESES_ADELANTE_DEFECTO = 3
OFFSET_DEFECTO_DIAS = 15

ORIGEN_MANUAL = "manual"
ORIGEN_AUTO = "auto"


def redondear_medio_paso(valor: float) -> float:
    """Redondea a la media unidad más cercana, con el mismo criterio que usa el
    usuario en terreno para fijar horas de riego o días de frecuencia:

        ,1  ,2            -> baja al entero  (8,1 / 8,2 -> 8,0)
        ,3  ,4  ,5  ,6     -> al medio        (8,3.. 8,6 -> 8,5)
        ,7  ,8  ,9         -> sube al entero  (8,7.. 8,9 -> 9,0)

    No es el redondeo simétrico habitual (que cortaría en ,25/,75): el corte de
    subida está en ,65, no en ,75. Es deliberado — el criterio del usuario es no
    quedarse corto de agua antes que ahorrar tiempo de riego.
    """
    entero = int(valor // 1)
    dec = round(valor - entero, 6)
    if dec < 0.25:
        return float(entero)
    if dec < 0.65:
        return entero + 0.5
    return float(entero + 1)


def aporte_mm(tasa_mm_h: float | None, horas: float | None) -> float | None:
    if tasa_mm_h is None or horas is None or horas <= 0:
        return None
    return round(tasa_mm_h * horas, 3)


def eto_mensual_historico(clima: dict[date, dict]) -> dict[int, float]:
    """mes (1-12) -> ETo promedio histórico, agrupando TODOS los años guardados.

    Se calcula solo, a partir del clima diario ya acumulado en la base (el mismo
    que usa la pestaña semanal). No hace falta cargarlo aparte: es el respaldo
    para seguir planificando el día en que falte DropControl.
    """
    por_mes: dict[int, list[float]] = {}
    for f, valores in clima.items():
        eto = valores.get("eto") if isinstance(valores, dict) else None
        if eto is None:
            continue
        por_mes.setdefault(f.month, []).append(float(eto))
    return {m: round(sum(vs) / len(vs), 3) for m, vs in por_mes.items() if vs}


def _eto_del_dia(mes: int, eto_mensual: dict[int, float]) -> float | None:
    return eto_mensual.get(mes)


def _dias_en_mes(anio: int, mes: int) -> int:
    return monthrange(anio, mes)[1]


def frecuencia_dias_mes(aporte: float | None, eto_mes: float | None) -> float | None:
    """Frecuencia teórica (días) SOLO como referencia a mostrar: demanda de ese
    mes ÷ aporte. La secuencia real no usa este número — camina día a día con
    `siguiente_fecha`, porque la demanda cambia de mes a mes dentro del mismo
    intervalo entre dos riegos."""
    if aporte is None or not eto_mes or eto_mes <= 0:
        return None
    return redondear_medio_paso(aporte / eto_mes)


def siguiente_fecha(desde: date, aporte: float | None,
                    eto_mensual: dict[int, float]) -> date | None:
    """Camina día a día desde `desde` acumulando demanda (ETo del mes de cada
    día) hasta cubrir `aporte`. Por eso la frecuencia varía sola según la época
    del año, sin que nadie tenga que recalcular nada a mano.

    None si no hay ETo para algún mes que haga falta cruzar (no se inventa).
    """
    if aporte is None or aporte <= 0:
        return None
    acumulado = 0.0
    dia = desde
    limite = desde + timedelta(days=730)          # tope de seguridad: 2 años
    while dia < limite:
        dia += timedelta(days=1)
        eto = _eto_del_dia(dia.month, eto_mensual)
        if eto is None:
            return None
        acumulado += eto
        if acumulado >= aporte:
            return dia
    return None


def generar_secuencia(desde: date | None, aporte: float | None,
                      eto_mensual: dict[int, float], hasta: date,
                      manuales: dict[int, date] | None = None) -> list[tuple[date, str]]:
    """Lista de (fecha, origen) hasta cubrir `hasta`. Se agrega UNA fecha más allá
    del horizonte a propósito: así el operario siempre ve el próximo riego real
    en vez de que la lista se corte justo antes de la fecha que más le importa.

    Un override manual en el índice i reemplaza esa fecha y la cadena sigue
    calculándose DESDE ella: mover un riego adelanta o atrasa naturalmente los
    que vienen después, que es como funciona en terreno (sondas, calicatas)."""
    manuales = manuales or {}
    secuencia: list[tuple[date, str]] = []
    cursor = desde
    indice = 0
    while cursor is not None and cursor < hasta and len(secuencia) < 60:
        if indice in manuales:
            cursor = manuales[indice]
            origen = ORIGEN_MANUAL
        else:
            cursor = siguiente_fecha(cursor, aporte, eto_mensual)
            origen = ORIGEN_AUTO
        if cursor is None:
            break
        secuencia.append((cursor, origen))
        indice += 1
    return secuencia


@dataclass
class FilaPlan:
    clave: str
    agrupador: str | None = None
    orientacion: str | None = None
    tasa_mm_h: float | None = None
    horas_sector: float | None = None
    horas_editadas: bool = False
    aporte_mm: float | None = None
    ultimo_real: date | None = None
    origen_ultimo: str | None = None            # "icc" | "manual" | None
    eto_mes_actual: float | None = None
    frecuencia_dias: float | None = None         # solo referencia, ver docstring
    secuencia: list[tuple[date, str]] = field(default_factory=list)

    @property
    def proximo(self) -> date | None:
        return self.secuencia[0][0] if self.secuencia else None

    @property
    def vencido(self) -> bool:
        hoy = date.today()
        return self.proximo is not None and self.proximo < hoy


def construir_plan(catalogo, ultimo_real: dict[str, date],
                   ultimo_manual: dict[str, date],
                   eto_mensual: dict[int, float],
                   horas_sector_manual: dict[str, float] | None = None,
                   secuencia_manual: dict[tuple[str, int], date] | None = None,
                   meses_adelante: int = MESES_ADELANTE_DEFECTO,
                   hoy: date | None = None) -> list[FilaPlan]:
    """Una fila por unidad del catálogo. `ultimo_real` viene del historial del
    ICC (se actualiza solo al cargar informes); `ultimo_manual` es lo que la
    persona corrigió a mano y SIEMPRE gana."""
    horas_sector_manual = horas_sector_manual or {}
    secuencia_manual = secuencia_manual or {}
    hoy = hoy or date.today()
    hasta = date(hoy.year + (hoy.month + meses_adelante - 1) // 12,
                (hoy.month + meses_adelante - 1) % 12 + 1, 1)

    defecto = {"P": getattr(catalogo, "horas_sector_poniente", 2.0),
              "O": getattr(catalogo, "horas_sector_oriente", 2.0)}

    filas = []
    for codigo, u in catalogo.unidades.items():
        fila = FilaPlan(clave=codigo, agrupador=u.agrupador, orientacion=u.orientacion,
                        tasa_mm_h=u.tasa_mm_h)

        if codigo in horas_sector_manual:
            fila.horas_sector = horas_sector_manual[codigo]
            fila.horas_editadas = True
        else:
            # Sin orientación conocida (planta que no usa ese concepto), se cae
            # al valor de "oriente" como único respaldo genérico.
            fila.horas_sector = defecto.get(u.orientacion, defecto["O"])
        fila.aporte_mm = aporte_mm(fila.tasa_mm_h, fila.horas_sector)

        if codigo in ultimo_manual:
            fila.ultimo_real = ultimo_manual[codigo]
            fila.origen_ultimo = ORIGEN_MANUAL
        elif codigo in ultimo_real:
            fila.ultimo_real = ultimo_real[codigo]
            fila.origen_ultimo = "icc"

        fila.eto_mes_actual = eto_mensual.get(hoy.month)
        fila.frecuencia_dias = frecuencia_dias_mes(fila.aporte_mm, fila.eto_mes_actual)

        manuales_unidad = {i: f for (c, i), f in secuencia_manual.items() if c == codigo}
        fila.secuencia = generar_secuencia(fila.ultimo_real, fila.aporte_mm,
                                           eto_mensual, hasta, manuales_unidad)
        filas.append(fila)

    filas.sort(key=lambda f: (f.proximo is None, f.proximo or date.max))
    return filas


def aplicar_offset_masivo(catalogo, ultimo_real: dict[str, date],
                          ultimo_manual: dict[str, date],
                          offset_dias: int = OFFSET_DEFECTO_DIAS) -> dict[str, date]:
    """La forma simple de programar: 'próximo = último real + N días' para TODAS
    las unidades a la vez. Sin ETo, sin aporte — un solo número que se aplica
    parejo. Devuelve {clave: fecha} lista para guardar como índice 0 de la
    secuencia manual de cada unidad."""
    salida = {}
    for codigo in catalogo.unidades:
        base = ultimo_manual.get(codigo) or ultimo_real.get(codigo)
        if base is not None:
            salida[codigo] = base + timedelta(days=offset_dias)
    return salida


__all__ = [
    "FilaPlan",
    "MESES_ADELANTE_DEFECTO",
    "OFFSET_DEFECTO_DIAS",
    "ORIGEN_AUTO",
    "ORIGEN_MANUAL",
    "aplicar_offset_masivo",
    "aporte_mm",
    "construir_plan",
    "eto_mensual_historico",
    "frecuencia_dias_mes",
    "generar_secuencia",
    "redondear_medio_paso",
    "siguiente_fecha",
]
