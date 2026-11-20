/**
 * Motor del plan automático de una semana. Port de
 * `backend/src/planificacion/plan-auto.logic.ts` (duplicación deliberada, igual
 * que `reposicion.ts`). Ver PLANIFICACION_DISEÑO.md §5.
 *
 * Planifica los 7 días (o el rango [desde, hasta] si se acota). Un día con riego
 * ya registrado (origen null + valor) se conserva. Un día editado a mano
 * ("manual") se re-propone pero va a `conflictos` para preguntar antes de
 * reemplazarlo. Con `bloquesFiltro`, solo genera para esos bloques.
 *
 * Fin de semana (sábado y domingo): se evita regar ahí salvo que sea
 * estrictamente necesario. Cada modo calcula el día que le toca a cada
 * bloque como siempre; al final, `evitarFinDeSemana` reubica lo que haya
 * caído en sábado/domingo en el día de semana libre más cercano —
 * viernes primero, y si ya está ocupado, jueves, miércoles, martes o
 * lunes, en ese orden. Solo si los cinco días de semana ya están ocupados
 * (u cerrados) esa semana el riego se queda en el fin de semana — ahí sí
 * es estrictamente necesario, no queda otro día disponible.
 */
import type { AutoPlanResultado, ModoAuto, OrigenCelda } from "@/api/types";

export interface BloqueAuto {
  id: string;
  zona: "ORIENTE" | "PONIENTE";
  mmPorRiego: number;
  horasNormales: number;
}

export interface RiegoLargoAuto {
  /** Ya resuelto — con el override manual aplicado si corresponde. */
  proximo: string | null;
  horas: number | null;
}

export interface EntradaAuto {
  dias: string[]; // 7 ISO
  modo: ModoAuto;
  frecuenciaDias: number;
  bloques: BloqueAuto[];
  pctReposicion: Record<string, Record<number, number>>;
  etoDia: (iso: string) => number | null;
  ultimoRiego: Record<string, string | null>;
  riegoLargo: Record<string, RiegoLargoAuto>;
  horasActuales: Record<string, (number | null)[]>;
  origenActual: Record<string, (OrigenCelda | null)[]>;
  desde?: string;
  hasta?: string;
  bloquesFiltro?: string[];
}

const DIA_MS = 864e5;
const parse = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const sumarDias = (iso: string, n: number) =>
  new Date(parse(iso) + n * DIA_MS).toISOString().slice(0, 10);
const diasEntre = (a: string, b: string) => Math.round((parse(b) - parse(a)) / DIA_MS);
const mesDe = (iso: string) => Number(iso.slice(5, 7));
const nulos = <T = number | null>(): T[] => new Array(7).fill(null) as T[];

/**
 * Si el automático dejó un riego "auto" en sábado(5) o domingo(6), lo mueve
 * al día de semana libre más cercano: viernes(4), y si ya está ocupado,
 * jueves(3), miércoles(2), martes(1) o lunes(0), en ese orden. Si los cinco
 * días de semana ya están ocupados (con otro auto ese día) o cerrados, el
 * riego se queda en el fin de semana — es estrictamente necesario, no hay
 * otro día disponible esa semana.
 */
function evitarFinDeSemana(
  fila: (number | null)[],
  filaOrigen: (OrigenCelda | null)[],
  abierto: (d: number) => boolean,
) {
  const DIAS_SEMANA = [4, 3, 2, 1, 0]; // viernes → lunes, de más a menos cercano al fin de semana
  for (const d of [5, 6]) {
    if (filaOrigen[d] !== "auto") continue;
    const libre = DIAS_SEMANA.find((c) => filaOrigen[c] !== "auto" && abierto(c));
    if (libre == null) continue;
    fila[libre] = fila[d];
    filaOrigen[libre] = "auto";
    fila[d] = null;
    filaOrigen[d] = null;
  }
}

export function generarPlanAuto(e: EntradaAuto): AutoPlanResultado {
  const { dias } = e;
  const [lunes, domingo] = [dias[0], dias[6]];
  const desde = e.desde ?? lunes;
  const hasta = e.hasta ?? domingo;
  const filtro = e.bloquesFiltro && e.bloquesFiltro.length ? new Set(e.bloquesFiltro) : null;

  const horas: Record<string, (number | null)[]> = {};
  const origen: Record<string, (OrigenCelda | null)[]> = {};
  const riegoLargoDia: Record<string, number | null> = {};
  const conflictos: { bloqueId: string; dia: number }[] = [];

  for (const b of e.bloques) {
    const prev = e.horasActuales[b.id] ?? nulos();
    const prevOrigen = e.origenActual[b.id] ?? nulos<OrigenCelda | null>();

    if (filtro && !filtro.has(b.id)) {
      horas[b.id] = prev.slice();
      origen[b.id] = prevOrigen.slice();
      continue;
    }

    const esReal = (d: number) => prevOrigen[d] == null && prev[d] != null;
    const abierto = (d: number) => !esReal(d) && dias[d] >= desde && dias[d] <= hasta;

    const fila = prev.slice();
    const filaOrigen = prevOrigen.slice();
    for (let d = 0; d < 7; d++) {
      if (!abierto(d)) continue;
      fila[d] = null;
      filaOrigen[d] = null;
    }

    const pctZona = e.pctReposicion[b.zona] ?? {};
    const piso = sumarDias(lunes, -14);
    const ur = e.ultimoRiego[b.id];
    const ancla = ur && ur > piso ? ur : piso;

    if (e.modo === "frecuencia") {
      const n = Math.max(1, Math.round(e.frecuenciaDias));
      let base = ancla;
      for (let d = 0; d < 7; d++) if (esReal(d) && dias[d] > base) base = dias[d];
      for (let d = 0; d < 7; d++) {
        if (!abierto(d)) continue;
        const delta = diasEntre(base, dias[d]);
        if (delta > 0 && delta % n === 0 && b.horasNormales > 0) {
          fila[d] = b.horasNormales;
          filaOrigen[d] = "auto";
        }
      }
    } else {
      let acum = 0;
      let seguro = 0;
      let dia = sumarDias(ancla, 1);
      while (dia <= domingo && seguro++ < 400) {
        const idx = diasEntre(lunes, dia);
        const enSemana = idx >= 0 && idx <= 6;
        if (enSemana && esReal(idx)) {
          acum = 0;
          dia = sumarDias(dia, 1);
          continue;
        }
        const et = e.etoDia(dia);
        if (et == null) break;
        acum += et * (pctZona[mesDe(dia)] ?? 1);
        if (acum >= b.mmPorRiego && b.mmPorRiego > 0) {
          acum -= b.mmPorRiego;
          if (enSemana && abierto(idx) && b.horasNormales > 0) {
            fila[idx] = b.horasNormales;
            filaOrigen[idx] = "auto";
          }
        }
        dia = sumarDias(dia, 1);
      }
    }
    evitarFinDeSemana(fila, filaOrigen, abierto);

    const rl = e.riegoLargo[b.id];
    let largoIdx: number | null = null;
    if (rl?.proximo) {
      const prox = rl.proximo;
      if (prox >= lunes && prox <= domingo) largoIdx = diasEntre(lunes, prox);
      else if (prox < lunes && diasEntre(prox, lunes) <= 7) largoIdx = 0;
      if (largoIdx != null && largoIdx >= 0 && largoIdx <= 6) {
        if (abierto(largoIdx)) {
          const h = rl.horas ?? (b.horasNormales ? b.horasNormales * 2 : null);
          if (h != null) {
            fila[largoIdx] = h;
            filaOrigen[largoIdx] = "auto";
          }
        }
      } else {
        largoIdx = null;
      }
    }
    riegoLargoDia[b.id] = largoIdx;

    for (let d = 0; d < 7; d++) {
      if (prevOrigen[d] === "manual" && prev[d] != null && prev[d] !== fila[d]) {
        conflictos.push({ bloqueId: b.id, dia: d });
      }
    }

    horas[b.id] = fila;
    origen[b.id] = filaOrigen;
  }

  return { horas, origen, riegoLargoDia, conflictos };
}
