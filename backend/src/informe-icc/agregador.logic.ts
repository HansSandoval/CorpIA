/**
 * Ciclos -> riego por bloque y jornada — puro.
 * Puerto de `riegos-icc/core/agregador.py`, sin lo que CorpIA ya resuelve por
 * su cuenta (mm aplicados, filas de bloques sin actividad, edición a mano).
 */
import type { CicloIcc, RiegoDia } from "./modelo";
import { completo, horasReales, horasReloj } from "./pareador.logic";

/** Redondeo decimal como el de la app de escritorio (sobre el valor exacto, no sobre `x * 10^n`). */
export const redondear = (n: number, decimales: number) => Number(n.toFixed(decimales));

/**
 * Un ciclo que arranca exactamente donde terminó el anterior es la reanudación
 * del mismo riego, no una programación nueva. Caso real: 7503O parte en
 * 2:30:00, corta en 1:57:42 y el segundo ciclo arranca justo en 1:57:42 — lo
 * programado fueron 2:30, no 2:30 + 1:57:42.
 */
function esContinuacion(ciclo: CicloIcc, anterior: CicloIcc | null): boolean {
  if (!anterior || ciclo.restanteInicioSeg == null || anterior.restanteFinSeg == null) return false;
  return ciclo.restanteInicioSeg === anterior.restanteFinSeg && anterior.restanteFinSeg > 0;
}

function horasProgramadasJornada(ciclos: CicloIcc[]): number | null {
  let total = 0;
  let hay = false;
  let anterior: CicloIcc | null = null;
  for (const c of ciclos) {
    if (c.restanteInicioSeg != null && !esContinuacion(c, anterior)) {
      total += c.restanteInicioSeg / 3600;
      hay = true;
    }
    anterior = c;
  }
  return hay ? redondear(total, 6) : null;
}

/** Ponderado por horas regadas. Si no hay horas utilizables, promedio simple. */
function caudalPonderado(ciclos: CicloIcc[]): number | null {
  let num = 0;
  let den = 0;
  const sueltos: number[] = [];
  for (const c of ciclos) {
    if (c.caudalM3h == null) continue;
    const h = horasReales(c);
    if (h && h > 0) {
      num += c.caudalM3h * h;
      den += h;
    } else {
      sueltos.push(c.caudalM3h);
    }
  }
  if (den > 0) return redondear(num / den, 2);
  if (sueltos.length) return redondear(sueltos.reduce((a, b) => a + b, 0) / sueltos.length, 2);
  return null;
}

/** El del último ciclo con valor > 0. Si todos vienen en 0, devuelve 0. */
function flujoEsperado(ciclos: CicloIcc[]): number | null {
  let ultimoPositivo: number | null = null;
  let ultimoCualquiera: number | null = null;
  for (const c of ciclos) {
    if (c.flujoEsperadoM3h == null) continue;
    ultimoCualquiera = c.flujoEsperadoM3h;
    if (c.flujoEsperadoM3h > 0) ultimoPositivo = c.flujoEsperadoM3h;
  }
  return ultimoPositivo ?? ultimoCualquiera;
}

const porInicio = (a: CicloIcc, b: CicloIcc) => {
  const ta = a.inicio ?? a.fin ?? "";
  const tb = b.inicio ?? b.fin ?? "";
  if (ta !== tb) return ta < tb ? -1 : 1;
  return (a.filaInicio ?? 0) - (b.filaInicio ?? 0);
};

const claveDe = (c: CicloIcc) => c.bloque ?? c.programaNorm;

/**
 * Una fila por (jornada, bloque u ornamental) que tuvo actividad. Impulsión y
 * heladas no entran: no son riego de un bloque.
 */
export function agregar(ciclos: CicloIcc[]): RiegoDia[] {
  const grupos = new Map<string, CicloIcc[]>();
  for (const c of ciclos) {
    if ((c.tipo !== "bloque" && c.tipo !== "ornamental") || c.jornada == null) continue;
    const k = `${c.jornada}|${claveDe(c)}`;
    const g = grupos.get(k);
    if (g) g.push(c);
    else grupos.set(k, [c]);
  }

  const filas: RiegoDia[] = [];
  for (const grupoSinOrden of grupos.values()) {
    const grupo = [...grupoSinOrden].sort(porInicio);
    const primero = grupo[0];
    const cerrados = grupo.filter((c) => c.cierre === "cerrado");
    const base = cerrados.length ? cerrados : grupo;

    const horas = cerrados.map(horasReales).filter((h): h is number => h != null);
    const reloj = cerrados.map(horasReloj).filter((h): h is number => h != null);
    const ultimoCerrado = cerrados.length ? cerrados[cerrados.length - 1] : null;
    const caudal = caudalPonderado(base);
    const esperado = flujoEsperado(base);
    const tiempos = grupo.flatMap((c) => [c.inicio, c.fin]).filter((t): t is string => t != null).sort();

    filas.push({
      jornada: primero.jornada as string,
      tipo: primero.tipo,
      clave: claveDe(primero),
      sector: primero.sector,
      orientacion: primero.orientacion,
      ciclos: grupo,
      nCiclos: grupo.length,
      horasContador: horas.length ? redondear(horas.reduce((a, b) => a + b, 0), 6) : null,
      horasReloj: reloj.length ? redondear(reloj.reduce((a, b) => a + b, 0), 6) : null,
      horasProgramadasIcc: horasProgramadasJornada(grupo),
      sinCierre: cerrados.length < grupo.length,
      cortes: cerrados.filter((c) => completo(c) === false).length,
      todosCompletos: cerrados.length ? cerrados.every((c) => completo(c) === true) : null,
      pendienteSeg: ultimoCerrado?.restanteFinSeg ?? null,
      caudalM3h: caudal,
      flujoEsperadoM3h: esperado,
      // NUNCA dividir sin verificar que el esperado sea > 0: viene en 0 en muchos programas.
      desvCaudalPct:
        caudal != null && esperado != null && esperado > 0 ? redondear(((caudal - esperado) * 100) / esperado, 1) : null,
      inicio: tiempos[0] ?? null,
      fin: tiempos[tiempos.length - 1] ?? null,
      observaciones: [...new Set(grupo.flatMap((c) => c.observaciones).filter(Boolean))],
    });
  }

  return filas.sort((a, b) => {
    if (a.jornada !== b.jornada) return a.jornada < b.jornada ? -1 : 1;
    if ((a.tipo !== "bloque") !== (b.tipo !== "bloque")) return a.tipo === "bloque" ? -1 : 1;
    return a.clave < b.clave ? -1 : a.clave > b.clave ? 1 : 0;
  });
}
