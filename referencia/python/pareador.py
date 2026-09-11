"""Pareo inicio -> finalizo y armado de ciclos.

Aquí vive el bug más probable de toda la app (§6.2 de la especificación
original): un mismo programa emite varios `inicio` seguidos sin `finalizo`
intermedio, y son re-anuncios del MISMO ciclo, no riegos distintos. Si esto se
implementa mal, un riego con 4 re-anuncios aparece como 4 riegos en vez de 1.
"""
from __future__ import annotations

from datetime import date, datetime, time, timedelta

from ..dominio.entidades import (
    AN_DELTA_NEGATIVO,
    AN_HUERFANO,
    AN_REANUNCIO,
    AN_RECARGA_ENTRE,
    AN_RECARGA_INTRA,
    CERRADO,
    NO_CLASIFICADO,
    SIN_CIERRE,
    SIN_INICIO,
    Anomalia,
    Ciclo,
    Evento,
)
from ..importacion.parser_eventos import formatear_duracion


def jornada_de(ts: datetime | None, hora_corte: time) -> date | None:
    """§6.1 — La jornada de riego es el día calendario del evento: 00:00 a 23:59.

    Un evento pertenece SIEMPRE a la fecha en que ocurrió — no se corre al día
    siguiente por ocurrir de noche. `hora_corte` se mantiene en la firma por
    compatibilidad con quienes ya la pasan (config, tests, UI) pero ya no se usa:
    quedó decidido así explícitamente (antes la jornada era nocturna y cruzaba
    la medianoche con un corte a las 20:00; se descartó ese diseño).
    """
    if ts is None:
        return None
    return ts.date()


def _nuevo_ciclo(ev: Evento, hora_corte: time, jornada: date | None = None) -> Ciclo:
    return Ciclo(
        programa=ev.programa or "",
        programa_norm=ev.programa_norm or "",
        tipo=ev.tipo,
        jornada=jornada if jornada is not None else jornada_de(ev.ts, hora_corte),
        unidad=ev.unidad,
        agrupador=ev.agrupador,
        orientacion=ev.orientacion,
        t_inicio=ev.ts,
        fila_inicio=ev.fila,
        restante_inicio=ev.restante,
        cierre=SIN_CIERRE,
    )


def parear(eventos: list[Evento], hora_corte: time) -> tuple[list[Ciclo], list[Anomalia]]:
    """Devuelve (ciclos, anomalías). Ningún evento clasificado se pierde."""
    ciclos: list[Ciclo] = []
    anomalias: list[Anomalia] = []
    abiertos: dict[str, Ciclo] = {}
    # (Agua Restante al cerrar, jornada de ese cierre) — el segundo dato es lo que
    # permite el punto siguiente: cuando el riego se corta y retoma más tarde.
    ultimo_cierre: dict[str, tuple[timedelta, date | None]] = {}

    # §3.3 trampa 9 — hay timestamps idénticos; el desempate debe ser estable,
    # por eso el segundo criterio es el número de fila original.
    ordenados = sorted(
        (e for e in eventos if e.tipo != NO_CLASIFICADO and e.estado),
        key=lambda e: (e.ts or datetime.min, e.fila),
    )

    for ev in ordenados:
        clave = ev.programa_norm or ""

        if ev.estado == "inicio":
            previo_fin, previo_jornada = ultimo_cierre.get(clave, (None, None))

            # --- ¿recarga entre ciclos? (§6.3) --------------------------------
            if previo_fin is not None and ev.restante is not None and ev.restante > previo_fin:
                anomalias.append(Anomalia(
                    clase=AN_RECARGA_ENTRE, programa=ev.programa or clave, fila=ev.fila,
                    jornada=jornada_de(ev.ts, hora_corte),
                    detalle=(f"El contador subió de {formatear_duracion(previo_fin)} a "
                             f"{formatear_duracion(ev.restante)} entre ciclos: recarga."),
                ))

            abierto = abiertos.get(clave)
            if abierto is None:
                # --- ¿es la continuación del riego que se cortó antes? -----------
                # Mismo criterio que usa "Programado" (agregador._es_continuacion):
                # el Agua Restante de este inicio es EXACTAMENTE el que dejó el
                # cierre anterior -> es el mismo riego retomado, no uno nuevo.
                #
                # PERO solo si el reinicio es inmediato: misma jornada o la del día
                # siguiente. Si la unidad quedó con agua pendiente y retomó una
                # semana después, son riegos SEPARADOS aunque el contador calce
                # — juntarlos metería horas de un día en la celda de otro muy
                # anterior y falsearía la trazabilidad.
                jornada_ev = jornada_de(ev.ts, hora_corte)
                es_continuacion = (
                    previo_fin is not None and ev.restante is not None
                    and ev.restante == previo_fin
                    and previo_jornada is not None and jornada_ev is not None
                    and 0 <= (jornada_ev - previo_jornada).days <= 1
                )
                nuevo = _nuevo_ciclo(ev, hora_corte,
                                     jornada=previo_jornada if es_continuacion else None)
                if es_continuacion and nuevo.jornada != jornada_ev:
                    nuevo.observaciones.append(
                        f"retomó un riego cortado antes: se cuenta en la jornada "
                        f"{previo_jornada}, no en la del reinicio")
                abiertos[clave] = nuevo
                continue

            # --- §6.2 re-anuncio del mismo ciclo ------------------------------
            abierto.reanuncios += 1
            anomalias.append(Anomalia(
                clase=AN_REANUNCIO, programa=ev.programa or clave, fila=ev.fila,
                jornada=abierto.jornada,
                detalle=(f"'inicio' repetido sin 'finalizo' intermedio "
                         f"(Agua Restante {formatear_duracion(ev.restante)}). "
                         f"Se consolida en el ciclo abierto en la fila {abierto.fila_inicio}."),
            ))

            # DECISIÓN: se conserva el Agua Restante del PRIMER inicio.
            # La especificación proponía usar el mayor de todos, pero eso solo se
            # diferencia cuando un re-anuncio trae un valor MÁS ALTO — o sea, una
            # recarga a mitad de ciclo — y en ese caso el máximo infla las horas
            # regadas con agua que nunca se aplicó. Mantener el primero es el
            # criterio conservador; el aumento se registra como anomalía visible.
            if (ev.restante is not None and abierto.restante_inicio is not None
                    and ev.restante > abierto.restante_inicio):
                anomalias.append(Anomalia(
                    clase=AN_RECARGA_INTRA, programa=ev.programa or clave, fila=ev.fila,
                    jornada=abierto.jornada,
                    detalle=(f"Un re-anuncio subió el contador de "
                             f"{formatear_duracion(abierto.restante_inicio)} a "
                             f"{formatear_duracion(ev.restante)} dentro del mismo ciclo. "
                             f"Se conserva el valor del primer inicio; revisar."),
                ))
                abierto.observaciones.append("recarga dentro del ciclo (valor no usado)")
            continue

        # ------------------------------ finalizo -----------------------------
        abierto = abiertos.pop(clave, None)
        if abierto is None:
            # §6.5 — el informe empieza a mitad de un riego. NO es un error.
            c = Ciclo(
                programa=ev.programa or "", programa_norm=clave, tipo=ev.tipo,
                jornada=jornada_de(ev.ts, hora_corte),
                unidad=ev.unidad, agrupador=ev.agrupador, orientacion=ev.orientacion,
                t_fin=ev.ts, fila_fin=ev.fila, restante_fin=ev.restante,
                cierre=SIN_INICIO, caudal=ev.caudal, flujo_esperado=ev.flujo_esperado,
            )
            c.observaciones.append("finalizo sin inicio: el informe arranca a mitad del riego")
            ciclos.append(c)
            anomalias.append(Anomalia(
                clase=AN_HUERFANO, programa=ev.programa or clave, fila=ev.fila,
                jornada=c.jornada,
                detalle="'finalizo' sin 'inicio' previo. Horas no calculables con este informe.",
            ))
            if ev.restante is not None:
                ultimo_cierre[clave] = (ev.restante, c.jornada)
            continue

        abierto.t_fin = ev.ts
        abierto.fila_fin = ev.fila
        abierto.restante_fin = ev.restante
        abierto.caudal = ev.caudal
        abierto.flujo_esperado = ev.flujo_esperado
        abierto.cierre = CERRADO
        if abierto.reanuncios:
            abierto.observaciones.append(f"{abierto.reanuncios} re-anuncio(s) consolidado(s)")

        if (abierto.restante_inicio is not None and abierto.restante_fin is not None
                and abierto.restante_fin > abierto.restante_inicio):
            anomalias.append(Anomalia(
                clase=AN_DELTA_NEGATIVO, programa=ev.programa or clave, fila=ev.fila,
                jornada=abierto.jornada,
                detalle=(f"El contador subió dentro del ciclo: "
                         f"{formatear_duracion(abierto.restante_inicio)} -> "
                         f"{formatear_duracion(abierto.restante_fin)}. "
                         f"Horas no confiables, se dejan vacías."),
            ))
            abierto.observaciones.append("delta negativo: horas no calculables")

        ciclos.append(abierto)
        if ev.restante is not None:
            ultimo_cierre[clave] = (ev.restante, abierto.jornada)

    # --- lo que quedó abierto al terminar el informe (§6.5) -------------------
    for clave, c in abiertos.items():
        c.cierre = SIN_CIERRE
        c.observaciones.append("inicio sin finalizo: riego en curso o cierre en el informe siguiente")
        if c.reanuncios:
            c.observaciones.append(f"{c.reanuncios} re-anuncio(s) consolidado(s)")
        ciclos.append(c)
        anomalias.append(Anomalia(
            clase=AN_HUERFANO, programa=c.programa, fila=c.fila_inicio, jornada=c.jornada,
            detalle="'inicio' sin 'finalizo'. Se resuelve solo al cargar el informe siguiente.",
        ))

    ciclos.sort(key=lambda c: (c.t_inicio or c.t_fin or datetime.min, c.fila_inicio or c.fila_fin or 0))
    return ciclos, anomalias
