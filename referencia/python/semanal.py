"""Pestaña de seguimiento semanal (§8 de la especificación original).

La semana va de lunes a domingo (7 columnas de día), una fila por unidad de
riego — todas las del catálogo salen sí o sí — más las filas editables de ET0
y Preci(mm). El pp usa horas realmente regadas × tasa del emisor. La demanda es
7 × ETo promedio, y el % de reposición compara mm totales contra esa demanda.

Regla de oro: `backend` NO importa `frontend`. Todo esto es computable desde
un test.
"""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass, field
from datetime import date, timedelta

from ..dominio.entidades import CERRADO, ORNAMENTAL, UNIDAD_RIEGO, RiegoDiario

DIAS_SEMANA = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"]

ET0 = "ET0"
PRECI = "PRECI"

# --- De dónde salió la fecha del ÚLTIMO RIEGO LARGO --------------------------
# El orden es la prioridad: lo puesto a mano gana siempre, y si no hay ningún
# riego que llegue al umbral se cae al último riego registrado, sea del largo que
# sea. Sin ese respaldo la columna queda vacía en cuanto el informe no trae riegos
# largos — que es justo lo que pasa con el informe de muestra, donde el riego más
# largo es de 3,29 h contra un umbral de 6 h.
ORIGEN_MANUAL = "manual"        # lo escribió una persona
ORIGEN_HISTORIAL = "historial"  # riego que SÍ superó el umbral de riego largo
ORIGEN_ULTIMO = "ultimo"        # respaldo: último riego de cualquier duración

ETIQUETA_ORIGEN = {
    ORIGEN_MANUAL: "puesto a mano",
    ORIGEN_HISTORIAL: "riego largo detectado en el historial",
    ORIGEN_ULTIMO: "último riego registrado (no llegó al umbral de riego largo)",
}


def clave_motivo_largo(clave: str) -> str:
    """El motivo del 'último riego largo' se guarda en la misma tabla (jornada,
    clave) que los motivos por día, pero con una clave sintética — si no,
    pisaría el motivo del día lunes de esa misma unidad."""
    return f"__largo__{clave}"


@dataclass
class FilaSemanal:
    """Una fila de la pestaña: ET0, Preci(mm), una unidad de riego o un ornamental."""
    tipo: str
    clave: str
    horas: list[float | None] = field(default_factory=lambda: [None] * 7)
    # Lo que dijo el informe, antes de cualquier corrección a mano. Nunca se pisa.
    horas_icc: list[float | None] = field(default_factory=lambda: [None] * 7)
    horas_editadas: list[bool] = field(default_factory=lambda: [False] * 7)
    # Motivo escrito a mano en el pop-up de corrección, día por día (§8.1.11).
    motivos: list[str | None] = field(default_factory=lambda: [None] * 7)
    # Segunda opinión de DropControl. NO reemplaza al ICC: solo sirve para marcar
    # el día en que los dos sistemas no dicen lo mismo.
    horas_dc: list[float | None] = field(default_factory=lambda: [None] * 7)
    difiere: list[bool] = field(default_factory=lambda: [False] * 7)
    tasa: float | None = None

    dias_regados: int | None = None
    horas_totales: float | None = None
    pp: float | None = None
    mm_total: float | None = None
    reposicion_pct: float | None = None
    ultimo_largo: date | None = None
    proximo_largo: date | None = None
    origen_largo: str | None = None
    horas_ultimo_largo: float | None = None   # cuántas horas se regaron ese día
    dias_para_proximo: int | None = None      # negativo = riego largo vencido
    motivo_largo: str | None = None           # motivo de la última corrección manual

    @property
    def largo_vencido(self) -> bool:
        return self.dias_para_proximo is not None and self.dias_para_proximo < 0

    @property
    def largo_es_estimado(self) -> bool:
        """True cuando la fecha es el respaldo, no un riego largo de verdad."""
        return self.origen_largo == ORIGEN_ULTIMO

    def explicacion_largo(self, tipo_unidad: str = "unidad") -> str:
        if self.ultimo_largo is None:
            return f"Sin riegos registrados para esta {tipo_unidad.lower()} todavía."
        partes = [f"{self.ultimo_largo:%d-%m-%Y} — {ETIQUETA_ORIGEN[self.origen_largo]}"]
        if self.horas_ultimo_largo is not None:
            partes.append(f"ese día regó {self.horas_ultimo_largo:.2f} h")
        if self.dias_para_proximo is not None:
            if self.dias_para_proximo < 0:
                partes.append(f"VENCIDO hace {-self.dias_para_proximo} día(s)")
            elif self.dias_para_proximo == 0:
                partes.append("corresponde HOY")
            else:
                partes.append(f"faltan {self.dias_para_proximo} día(s)")
        return " · ".join(partes)

    @property
    def es_clima(self) -> bool:
        return self.tipo in (ET0, PRECI)

    @property
    def es_unidad(self) -> bool:
        return self.tipo == UNIDAD_RIEGO


@dataclass
class Semana:
    """La semana completa, lista para mostrar o exportar."""
    lunes: date
    dias: list[date]
    filas: list[FilaSemanal] = field(default_factory=list)

    eto_promedio: float | None = None
    precipitacion_sem: float | None = None
    demanda: float | None = None


def _promedio(valores: list[float | None]) -> float | None:
    ok = [v for v in valores if v is not None]
    return round(sum(ok) / len(ok), 3) if ok else None


def _suma(valores: list[float | None]) -> float | None:
    ok = [v for v in valores if v is not None]
    return round(sum(ok), 3) if ok else None


def horas_por_jornada(ciclos: list) -> dict[str, dict[date, float]]:
    """Horas REALES regadas por (clave, jornada), sumadas sobre todos los ciclos.

    Una unidad que riega dos veces el mismo día se suma en una celda (decisión
    §8.1.2: hoy la app las suma).
    """
    por: dict[str, dict[date, float]] = defaultdict(lambda: defaultdict(float))
    for c in ciclos:
        if c.tipo not in (UNIDAD_RIEGO, ORNAMENTAL) or c.jornada is None:
            continue
        if c.cierre != CERRADO or c.horas_reales is None:
            continue
        por[c.clave][c.jornada] += c.horas_reales
    salida: dict[str, dict[date, float]] = {}
    for clave, dias in por.items():
        salida[clave] = {j: round(h, 6) for j, h in dias.items()}
    return salida


def ultimos_largos(ciclos: list, catalogo, hasta: date) -> dict[str, tuple[date, str, float]]:
    """clave -> (fecha, origen, horas de ese día).

    Dos pasadas, en este orden:

    1. Última jornada ≤ `hasta` en que la unidad regó **≥ horas_riego_largo**.
       Ese es el riego largo de verdad.
    2. Si no hay ninguna, la **última jornada con riego de cualquier duración**.
       Es un respaldo, se marca como tal y no se hace pasar por riego largo.

    Sin el paso 2 la columna queda vacía apenas el informe no trae riegos de 6 h,
    que es el caso del informe de muestra (máximo 3,29 h). El respaldo se puede
    desactivar con `usar_ultimo_riego_como_largo: false` en ajustes.json.
    """
    umbral = getattr(catalogo, "horas_riego_largo", 6.0)
    permitir_respaldo = getattr(catalogo, "usar_ultimo_riego_como_largo", True)
    por = horas_por_jornada(ciclos)

    salida: dict[str, tuple[date, str, float]] = {}
    for clave, dias in por.items():
        candidatos = {j: h for j, h in dias.items() if j <= hasta and h > 0}
        if not candidatos:
            continue
        largos = [j for j, h in candidatos.items() if h >= umbral]
        if largos:
            j = max(largos)
            salida[clave] = (j, ORIGEN_HISTORIAL, candidatos[j])
        elif permitir_respaldo:
            j = max(candidatos)
            salida[clave] = (j, ORIGEN_ULTIMO, candidatos[j])
    return salida


def construir(lunes: date, riegos: list[RiegoDiario], catalogo,
              clima: dict[date, dict] | None = None,
              ciclos: list | None = None,
              largos_manuales: dict[str, date] | None = None,
              hoy: date | None = None,
              horas_manuales: dict[tuple[str, str], float] | None = None,
              motivos_manuales: dict[tuple[str, str], str] | None = None) -> Semana:
    """Arma la `Semana` a partir de los riegos de la semana, el clima a mano y el
    historial.

    `riegos`           filas RiegoDiario de las 7 jornadas
    `clima`            {fecha: {"eto", "precipitacion"}} guardado por fecha
    `ciclos`           todos los ciclos del historial (para deducir riego largo)
    `largos_manuales`  {clave: fecha} puestos a mano; ganan sobre el historial
    `motivos_manuales` {(fecha ISO, clave): texto} el porqué de cada corrección a
                       mano (§8.1.11), para mostrarlo al pasar por encima.
    """
    clima = clima or {}
    largos_manuales = largos_manuales or {}
    horas_manuales = horas_manuales or {}
    motivos_manuales = motivos_manuales or {}
    dias = [lunes + timedelta(days=i) for i in range(7)]

    eto = [_redondear(clima.get(d, {}).get("eto")) for d in dias]
    preci = [_redondear(clima.get(d, {}).get("precipitacion")) for d in dias]

    eto_promedio = _promedio(eto)
    precipitacion_sem = _suma(preci)
    demanda = round(7 * eto_promedio, 3) if eto_promedio is not None else None

    largos_auto = ultimos_largos(ciclos or [], catalogo, dias[-1])
    # El vencimiento se mide contra el final de la semana que se está viendo, no
    # contra la fecha del computador: así el aviso tiene sentido al revisar una
    # semana pasada.
    referencia = hoy or dias[-1]
    dias_ciclo = int(getattr(catalogo, "dias_ciclo_riego_largo", 15))

    por_dia: dict[tuple[str, date], float] = {
        (f.clave, f.jornada): f.horas_reales
        for f in riegos if f.horas_reales is not None and f.jornada in dias
    }

    filas: list[FilaSemanal] = []

    def _motivos_de(clave: str) -> list[str | None]:
        return [motivos_manuales.get((d.isoformat(), clave)) for d in dias]

    # --- ET0 y Preci(mm), editables -------------------------------------------
    filas.append(FilaSemanal(tipo=ET0, clave="ET0", horas=eto, motivos=_motivos_de("ET0")))
    filas.append(FilaSemanal(tipo=PRECI, clave="Preci(mm)", horas=preci,
                             motivos=_motivos_de("Preci(mm)")))

    def _horas_de(clave: str) -> tuple[list, list, list]:
        """(horas en uso, horas del informe, cuáles se corrigieron a mano)."""
        icc, usadas, editadas = [], [], []
        for d in dias:
            del_icc = _redondear(por_dia.get((clave, d)))
            manual = horas_manuales.get((d.isoformat(), clave))
            icc.append(del_icc)
            usadas.append(_redondear(manual) if manual is not None else del_icc)
            editadas.append(manual is not None)
        return usadas, icc, editadas

    # --- las unidades del catálogo, en su orden (§7.5) -----------------------
    for codigo, u in catalogo.unidades.items():
        horas, icc, editadas = _horas_de(codigo)
        fila = FilaSemanal(tipo=UNIDAD_RIEGO, clave=codigo, horas=horas, horas_icc=icc,
                           horas_editadas=editadas, motivos=_motivos_de(codigo),
                           tasa=u.tasa_mm_h)
        _completar_unidad(fila, eto_promedio, precipitacion_sem, demanda)
        _resolver_riego_largo(fila, largos_manuales, largos_auto, referencia, dias_ciclo)
        fila.motivo_largo = motivos_manuales.get((lunes.isoformat(), clave_motivo_largo(codigo)))
        filas.append(fila)

    # --- ornamentales: sin fórmulas (§8.1.3, decisión del usuario) -------------
    for nombre in sorted(catalogo.ornamentales):
        horas, icc, editadas = _horas_de(nombre)
        fila = FilaSemanal(tipo=ORNAMENTAL, clave=nombre, horas=horas, horas_icc=icc,
                           horas_editadas=editadas, motivos=_motivos_de(nombre))
        fila.dias_regados = sum(1 for h in fila.horas if h and h > 0) or None
        fila.horas_totales = _suma(fila.horas)
        filas.append(fila)

    return Semana(lunes=lunes, dias=dias, filas=filas,
                  eto_promedio=eto_promedio, precipitacion_sem=precipitacion_sem,
                  demanda=demanda)


def marcar_contraste(semana: "Semana", dropcontrol: dict[tuple[str, str], float],
                     tolerancia: float = 0.25) -> int:
    """Marca los días en que el ICC y DropControl no coinciden. Devuelve cuántos.

    **El ICC no se toca.** Esto solo enciende una marca para que alguien mire ese
    día: puede ser que el informe se bajó antes de que terminara el riego, que el
    ICC no capturó un evento, o que DropControl esté mal. La app no decide cuál de
    los dos tiene razón — para eso está la persona.

    `tolerancia` en horas: bajo eso se considera que dicen lo mismo (0,25 h = 15 min).
    """
    if not dropcontrol:
        return 0
    # Solo se comparan las unidades de las que DropControl SÍ tiene datos. Una
    # unidad que no está en el mapeo de zonas no tiene segunda opinión, y
    # marcarla sería una alarma falsa: el silencio de DropControl no es un
    # desacuerdo.
    cubiertos = {clave for clave, _ in dropcontrol}
    n = 0
    for fila in semana.filas:
        if fila.es_clima or fila.clave not in cubiertos:
            continue
        for i, dia in enumerate(semana.dias):
            dc = dropcontrol.get((fila.clave, dia.isoformat()))
            fila.horas_dc[i] = dc
            icc = fila.horas[i]
            if dc is None and icc is None:
                continue
            if abs((dc or 0.0) - (icc or 0.0)) > tolerancia:
                fila.difiere[i] = True
                n += 1
    return n


def _redondear(v: float | None) -> float | None:
    return None if v is None else round(v, 3)


def _completar_unidad(fila: FilaSemanal, eto_promedio, precipitacion_sem,
                      demanda) -> None:
    fila.dias_regados = sum(1 for h in fila.horas if h and h > 0) or None
    fila.horas_totales = _suma(fila.horas)
    if fila.horas_totales and fila.tasa:
        fila.pp = round(fila.horas_totales * fila.tasa, 3)
    if fila.pp is not None:
        mm = fila.pp
        if precipitacion_sem:
            mm += precipitacion_sem
        fila.mm_total = round(mm, 3)
    if fila.mm_total is not None and demanda and demanda > 0:
        fila.reposicion_pct = round(fila.mm_total * 100.0 / demanda, 1)


def _resolver_riego_largo(fila: FilaSemanal, manuales: dict[str, date],
                          autos: dict[str, tuple[date, str, float]],
                          hoy: date, dias_ciclo: int) -> None:
    """Prioridad: lo puesto a mano > riego largo detectado > último riego."""
    if fila.clave in manuales:
        fila.ultimo_largo = manuales[fila.clave]
        fila.origen_largo = ORIGEN_MANUAL
    elif fila.clave in autos:
        fila.ultimo_largo, fila.origen_largo, fila.horas_ultimo_largo = autos[fila.clave]

    if fila.ultimo_largo is not None:
        fila.proximo_largo = fila.ultimo_largo + timedelta(days=dias_ciclo)
        fila.dias_para_proximo = (fila.proximo_largo - hoy).days


__all__ = [
    "DIAS_SEMANA",
    "ET0",
    "ETIQUETA_ORIGEN",
    "ORIGEN_HISTORIAL",
    "ORIGEN_MANUAL",
    "ORIGEN_ULTIMO",
    "PRECI",
    "FilaSemanal",
    "Semana",
    "clave_motivo_largo",
    "construir",
    "horas_por_jornada",
    "marcar_contraste",
    "ultimos_largos",
]
