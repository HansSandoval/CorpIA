/**
 * Motor del plan automático de una semana. Port de
 * `frontend/src/lib/planAuto.ts` (duplicación deliberada, igual que
 * `reposicion.logic.ts`). Ver PLANIFICACION_DISEÑO.md §5.
 *
 *   frecuencia : riego normal cada N días, anclado al último riego real.
 *   historico  : se camina día a día acumulando `etoDia × %reposición` y se
 *                pone un riego cuando el acumulado alcanza `mmPorRiego`
 *                (la lógica de la hoja "Programa riego Paltos LR").
 *
 * Planifica LOS 7 DÍAS de la semana. Un día que ya tiene un riego registrado
 * (origen null + valor: dato real de terreno / ICC) se conserva y no se toca.
 * Un día editado a mano (origen "manual") se re-propone pero se lista en
 * `conflictos` para que el frontend pregunte antes de reemplazarlo.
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
import type { AutoPlanResultado, ModoAuto, OrigenCelda } from "../contracts";

export interface BloqueAuto {
  id: string;
  zona: "ORIENTE" | "PONIENTE";
  mmPorRiego: number; // pp_sistema × horas_normales
  horasNormales: number;
}

export interface RiegoLargoAuto {
  /** Ya resuelto — con el override manual aplicado si corresponde. */
  proximo: string | null;
  horas: number | null;
}

export interface EntradaAuto {
  dias: string[]; // 7 ISO, lunes→domingo
  modo: ModoAuto;
  frecuenciaDias: number;
  bloques: BloqueAuto[];
  /** zona -> (mes 1-12 -> % reposición, fracción) */
  pctReposicion: Record<string, Record<number, number>>;
  /** ETo diaria de referencia por fecha ISO (histórico ÷ días del mes). */
  etoDia: (iso: string) => number | null;
  /** bloqueId -> fecha ISO del último riego real anterior a la semana. */
  ultimoRiego: Record<string, string | null>;
  riegoLargo: Record<string, RiegoLargoAuto>;
  /** Estado actual de la grilla, para conservar lo real y detectar conflictos. */
  horasActuales: Record<string, (number | null)[]>;
  origenActual: Record<string, (OrigenCelda | null)[]>;
  /** Acotar a fechas ISO [desde, hasta] (inclusive). Por defecto, toda la semana. */
  desde?: string;
  hasta?: string;
  /** Solo estos bloques (ids). Por defecto, todos. */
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
  const lunes = dias[0];
  const domingo = dias[6];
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

    // Bloque no seleccionado: se devuelve tal cual, sin tocar.
    if (filtro && !filtro.has(b.id)) {
      horas[b.id] = prev.slice();
      origen[b.id] = prevOrigen.slice();
      continue;
    }

    // "real": ya regado y registrado (sin origen, con valor). No se toca nunca.
    const esReal = (d: number) => prevOrigen[d] == null && prev[d] != null;
    // Día que el automático puede escribir: dentro del rango y no es real.
    const abierto = (d: number) => !esReal(d) && dias[d] >= desde && dias[d] <= hasta;

    const fila: (number | null)[] = prev.slice();
    const filaOrigen: (OrigenCelda | null)[] = prevOrigen.slice();
    for (let d = 0; d < 7; d++) {
      if (!abierto(d)) continue;
      fila[d] = null;
      filaOrigen[d] = null;
    }

    const pctZona = e.pctReposicion[b.zona] ?? {};
    // Ancla: el último riego real anterior a la semana, pero como mucho 14 días
    // atrás — si el registro está viejo (el Excel deja de anotarse), no tiene
    // sentido "recuperar" semanas de déficit; se arranca con el cultivo a media
    // dotación.
    const piso = sumarDias(lunes, -14);
    const ur = e.ultimoRiego[b.id];
    const ancla = ur && ur > piso ? ur : piso;

    if (e.modo === "frecuencia") {
      const n = Math.max(1, Math.round(e.frecuenciaDias));
      // Base: último riego real dentro de la semana si lo hay, si no el ancla.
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
      // Histórico: se camina día a día desde el ancla hasta el domingo. Un día
      // con riego real cuenta como riego (resetea el acumulado) pero no se pone
      // valor automático encima.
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
        if (et == null) break; // sin ETo no se inventa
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

    // Riego largo: el día `próximo` (calculado, o fijado a mano) si cae en la
    // semana (o vencido hasta 7 días antes → primer día de la semana).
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

    // Conflictos: solo días editados a mano que cambian.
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

function nulos<T = number | null>(): T[] {
  return new Array(7).fill(null) as T[];
}
