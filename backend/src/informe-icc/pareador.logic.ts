/**
 * Emparejamiento `inicio` -> `finalizo` y armado de ciclos — puro.
 * Puerto de `riegos-icc/core/pareador.py`.
 *
 * Acá vive el error más fácil de cometer: un mismo programa emite varios
 * `inicio` seguidos sin `finalizo` entre medio, y son re-anuncios del MISMO
 * ciclo, no riegos distintos. Mal hecho, 6501O aparece con 4 riegos en vez de 1.
 */
import type { Anomalia, CicloIcc, EventoIcc } from "./modelo";
import { formatearDuracion } from "./parser.logic";
import { diasEntre, sumarDias } from "../lib/fecha";

/**
 * Día de la planificación al que pertenece un evento.
 *
 * El programa diario de CorpIA parte a las 17:00 de la tarde anterior y
 * termina con el turno de las 16:00 (`TURNOS_BASE`): lo que arranca desde
 * `horaCorte` en adelante ya es riego del día siguiente. Con `horaCorte`
 * null la jornada es el día calendario (así trabaja la app de escritorio).
 */
export function jornadaDe(ts: string | null, horaCorte: string | null): string | null {
  if (!ts) return null;
  const fecha = ts.slice(0, 10);
  if (horaCorte && ts.slice(11, 16) >= horaCorte) return sumarDias(fecha, 1);
  return fecha;
}

function nuevoCiclo(ev: EventoIcc, jornada: string | null): CicloIcc {
  return {
    programa: ev.programa ?? "",
    programaNorm: ev.programaNorm ?? "",
    tipo: ev.tipo,
    jornada,
    bloque: ev.bloque,
    sector: ev.sector,
    orientacion: ev.orientacion,
    inicio: ev.ts,
    fin: null,
    filaInicio: ev.fila,
    filaFin: null,
    restanteInicioSeg: ev.restanteSeg,
    restanteFinSeg: null,
    cierre: "sin_cierre",
    reanuncios: 0,
    caudalM3h: null,
    flujoEsperadoM3h: null,
    observaciones: [],
  };
}

const porTiempoYFila = (a: { ts: string | null; fila: number }, b: { ts: string | null; fila: number }) => {
  const ta = a.ts ?? "";
  const tb = b.ts ?? "";
  if (ta !== tb) return ta < tb ? -1 : 1;
  return a.fila - b.fila;
};

export interface OpcionesPareo {
  /**
   * Horas tras las cuales un ciclo abierto ya no espera su `finalizo`: ese
   * evento se perdió (típicamente por una falla de comunicación). Sin esto, el
   * `inicio` de días después se toma como re-anuncio y su riego termina
   * cargado a la fecha del ciclo viejo. null = nunca (como la app de escritorio).
   */
  maxHorasAbierto?: number | null;
}

/** Devuelve ciclos y anomalías. Ningún evento clasificado se pierde. */
export function parear(
  eventos: EventoIcc[],
  horaCorte: string | null,
  opciones: OpcionesPareo = {},
): { ciclos: CicloIcc[]; anomalias: Anomalia[] } {
  const maxHorasAbierto = opciones.maxHorasAbierto ?? null;
  const ciclos: CicloIcc[] = [];
  const anomalias: Anomalia[] = [];
  const abiertos = new Map<string, CicloIcc>();
  // Agua Restante y jornada del último cierre de cada programa: lo que permite
  // reconocer un riego que se cortó y se retomó más tarde.
  const ultimoCierre = new Map<string, { restante: number; jornada: string | null }>();

  // Hay timestamps idénticos: el desempate es el número de fila original.
  const ordenados = eventos
    .filter((e) => e.tipo !== "no_clasificado" && (e.estado === "inicio" || e.estado === "finalizo"))
    .sort(porTiempoYFila);

  /** Cierra como "sin cierre" el ciclo abierto de `clave` si lleva demasiado tiempo esperando su finalizo. */
  const descartarSiVencio = (clave: string, ahora: string | null): void => {
    const abierto = abiertos.get(clave);
    if (!abierto || maxHorasAbierto == null || !abierto.inicio || !ahora) return;
    const horas = (aMs(ahora) - aMs(abierto.inicio)) / 3_600_000;
    if (horas <= maxHorasAbierto) return;
    abiertos.delete(clave);
    abierto.observaciones.push(`inicio sin finalizo: el siguiente evento del programa llegó ${Math.round(horas)} h después`);
    if (abierto.reanuncios) abierto.observaciones.push(`${abierto.reanuncios} re-anuncio(s) consolidado(s)`);
    ciclos.push(abierto);
    anomalias.push({
      clase: "huerfano",
      programa: abierto.programa,
      fila: abierto.filaInicio,
      jornada: abierto.jornada,
      detalle: `'inicio' sin 'finalizo': el siguiente evento del programa llegó ${Math.round(horas)} h después.`,
    });
  };

  for (const ev of ordenados) {
    // Un bloque se parea por su CÓDIGO, no por cómo lo nombre el ICC: si a mitad de un
    // riego el programa pasa de "750 7502O" a "7502O" (o a un alias), el inicio y el
    // finalizo siguen siendo del mismo riego.
    const clave = ev.tipo === "bloque" && ev.bloque ? ev.bloque : (ev.programaNorm ?? "");
    const programa = ev.programa || clave;
    descartarSiVencio(clave, ev.ts);

    if (ev.estado === "inicio") {
      const previo = ultimoCierre.get(clave);

      // ¿Recarga entre ciclos? El contador subió respecto del último cierre.
      if (previo && ev.restanteSeg != null && ev.restanteSeg > previo.restante) {
        anomalias.push({
          clase: "recarga_entre_ciclos",
          programa,
          fila: ev.fila,
          jornada: jornadaDe(ev.ts, horaCorte),
          detalle:
            `El contador subió de ${formatearDuracion(previo.restante)} a ` +
            `${formatearDuracion(ev.restanteSeg)} entre ciclos: recarga.`,
        });
      }

      const abierto = abiertos.get(clave);
      if (!abierto) {
        // ¿Es la continuación del riego que se cortó antes? El Agua Restante
        // de este inicio es EXACTAMENTE el que dejó el cierre anterior: es el
        // mismo riego retomado, y se cuenta en la jornada en que empezó.
        // Solo si el reinicio es inmediato (misma jornada o la siguiente): si
        // retomó una semana después son riegos separados aunque el contador
        // calce — juntarlos metería horas de un día en otro muy anterior.
        const jornadaEv = jornadaDe(ev.ts, horaCorte);
        const dias =
          previo?.jornada != null && jornadaEv != null ? diasEntre(previo.jornada, jornadaEv) : null;
        const esContinuacion =
          previo != null && ev.restanteSeg != null && ev.restanteSeg === previo.restante && dias != null && dias >= 0 && dias <= 1;
        const nuevo = nuevoCiclo(ev, esContinuacion ? previo.jornada : jornadaEv);
        if (esContinuacion && nuevo.jornada !== jornadaEv) {
          nuevo.observaciones.push(
            `retomó un riego cortado antes: se cuenta en la jornada ${previo.jornada}, no en la del reinicio`,
          );
        }
        abiertos.set(clave, nuevo);
        continue;
      }

      // Re-anuncio del mismo ciclo.
      abierto.reanuncios += 1;
      anomalias.push({
        clase: "reanuncio",
        programa,
        fila: ev.fila,
        jornada: abierto.jornada,
        detalle:
          `'inicio' repetido sin 'finalizo' intermedio (Agua Restante ${formatearDuracion(ev.restanteSeg)}). ` +
          `Se consolida en el ciclo abierto en la fila ${abierto.filaInicio}.`,
      });

      // Se conserva el Agua Restante del PRIMER inicio. Un re-anuncio con un
      // valor más alto es una recarga a mitad de ciclo: tomar el mayor
      // inflaría las horas regadas con agua que nunca se aplicó.
      if (ev.restanteSeg != null && abierto.restanteInicioSeg != null && ev.restanteSeg > abierto.restanteInicioSeg) {
        anomalias.push({
          clase: "recarga_intra_ciclo",
          programa,
          fila: ev.fila,
          jornada: abierto.jornada,
          detalle:
            `Un re-anuncio subió el contador de ${formatearDuracion(abierto.restanteInicioSeg)} a ` +
            `${formatearDuracion(ev.restanteSeg)} dentro del mismo ciclo. Se conserva el valor del primer inicio; revisar.`,
        });
        abierto.observaciones.push("recarga dentro del ciclo (valor no usado)");
      }
      continue;
    }

    // ------------------------------ finalizo ------------------------------
    const abierto = abiertos.get(clave);
    if (!abierto) {
      // El informe empieza a mitad de un riego. No es un error.
      const c: CicloIcc = {
        ...nuevoCiclo(ev, jornadaDe(ev.ts, horaCorte)),
        inicio: null,
        filaInicio: null,
        restanteInicioSeg: null,
        fin: ev.ts,
        filaFin: ev.fila,
        restanteFinSeg: ev.restanteSeg,
        cierre: "sin_inicio",
        caudalM3h: ev.caudalM3h,
        flujoEsperadoM3h: ev.flujoEsperadoM3h,
      };
      c.observaciones.push("finalizo sin inicio: el informe arranca a mitad del riego");
      ciclos.push(c);
      anomalias.push({
        clase: "huerfano",
        programa,
        fila: ev.fila,
        jornada: c.jornada,
        detalle: "'finalizo' sin 'inicio' previo. Horas no calculables con este informe.",
      });
      if (ev.restanteSeg != null) ultimoCierre.set(clave, { restante: ev.restanteSeg, jornada: c.jornada });
      continue;
    }
    abiertos.delete(clave);

    abierto.fin = ev.ts;
    abierto.filaFin = ev.fila;
    abierto.restanteFinSeg = ev.restanteSeg;
    abierto.caudalM3h = ev.caudalM3h;
    abierto.flujoEsperadoM3h = ev.flujoEsperadoM3h;
    abierto.cierre = "cerrado";
    if (abierto.reanuncios) abierto.observaciones.push(`${abierto.reanuncios} re-anuncio(s) consolidado(s)`);

    if (
      abierto.restanteInicioSeg != null &&
      abierto.restanteFinSeg != null &&
      abierto.restanteFinSeg > abierto.restanteInicioSeg
    ) {
      anomalias.push({
        clase: "delta_negativo",
        programa,
        fila: ev.fila,
        jornada: abierto.jornada,
        detalle:
          `El contador subió dentro del ciclo: ${formatearDuracion(abierto.restanteInicioSeg)} -> ` +
          `${formatearDuracion(abierto.restanteFinSeg)}. Horas no confiables, se dejan vacías.`,
      });
      abierto.observaciones.push("delta negativo: horas no calculables");
    }

    ciclos.push(abierto);
    if (ev.restanteSeg != null) ultimoCierre.set(clave, { restante: ev.restanteSeg, jornada: abierto.jornada });
  }

  // Lo que quedó abierto al terminar el informe.
  for (const c of abiertos.values()) {
    c.cierre = "sin_cierre";
    c.observaciones.push("inicio sin finalizo: riego en curso o cierre en el informe siguiente");
    if (c.reanuncios) c.observaciones.push(`${c.reanuncios} re-anuncio(s) consolidado(s)`);
    ciclos.push(c);
    anomalias.push({
      clase: "huerfano",
      programa: c.programa,
      fila: c.filaInicio,
      jornada: c.jornada,
      detalle: "'inicio' sin 'finalizo'. Se resuelve solo al cargar el informe siguiente.",
    });
  }

  ciclos.sort((a, b) =>
    porTiempoYFila(
      { ts: a.inicio ?? a.fin, fila: a.filaInicio ?? a.filaFin ?? 0 },
      { ts: b.inicio ?? b.fin, fila: b.filaInicio ?? b.filaFin ?? 0 },
    ),
  );
  return { ciclos, anomalias };
}

// --------------------------------------------------------- valores derivados

/** SIEMPRE del delta de Agua Restante, jamás del reloj. null si el ciclo no cerró o el contador subió. */
export function horasReales(c: CicloIcc): number | null {
  if (c.cierre !== "cerrado" || c.restanteInicioSeg == null || c.restanteFinSeg == null) return null;
  const delta = c.restanteInicioSeg - c.restanteFinSeg;
  return delta < 0 ? null : delta / 3600;
}

/** Lo que el equipo tenía cargado al arrancar el ciclo. */
export function horasProgramadas(c: CicloIcc): number | null {
  return c.restanteInicioSeg == null ? null : c.restanteInicioSeg / 3600;
}

/** Tiempo de reloj entre inicio y fin. Solo para auditoría: NO es lo regado. */
export function horasReloj(c: CicloIcc): number | null {
  if (!c.inicio || !c.fin) return null;
  return (aMs(c.fin) - aMs(c.inicio)) / 3_600_000;
}

/** completo ⟺ Agua Restante(finalizo) == 0. */
export function completo(c: CicloIcc): boolean | null {
  if (c.cierre !== "cerrado" || c.restanteFinSeg == null) return null;
  return c.restanteFinSeg === 0;
}

/** Hora de reloj `YYYY-MM-DDTHH:MM:SS` -> ms, tratándola como UTC: solo sirve para restar. */
function aMs(ts: string): number {
  const [f, h] = ts.split("T");
  const [y, m, d] = f.split("-").map(Number);
  const [hh, mm, ss] = h.split(":").map(Number);
  return Date.UTC(y, m - 1, d, hh, mm, ss);
}
