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
 *   semanal    : N riegos por semana en cada bloque, sin pasar de `maxSecos` días
 *                seguidos sin riego. El descanso es por sector, repartido en
 *                la semana.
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
import type { AutoPlanResultado, ModoAuto, OrigenCelda, RiegosSemana } from "../contracts";

export interface BloqueAuto {
  id: string;
  zona: "ORIENTE" | "PONIENTE";
  sector: string;
  caudalLs: number;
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
  /** Con modo "semanal". */
  riegosSemana?: RiegosSemana;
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

/** Modo "semanal": cuántos días por semana riega un bloque. */
export const diasDeRiego = (r: RiegosSemana, b: Pick<BloqueAuto, "id" | "zona">) =>
  r.bloques?.[b.id] ?? (b.zona === "ORIENTE" ? r.oriente : r.poniente);
const grupoDe = (r: RiegosSemana, b: BloqueAuto) => `${b.sector}|${diasDeRiego(r, b)}`;
const veces = (m: number) => Array.from({ length: 7 }, (_, d) => (m >> d) & 1).reduce((a, b) => a + b, 0);
const riegaEl = (m: number, d: number) => ((m >> d) & 1) === 1;
/** Las 128 combinaciones de días de una semana (bit 0 = lunes). */
const MASCARAS = Array.from({ length: 128 }, (_, m) => m);

/** Días secos que pasan del máximo, con `antes` días secos ya corridos al llegar el lunes y `despues` los que siguen al domingo. */
function secosDeMas(m: number, antes: number, despues: number, max: number): number {
  let seguidos = antes;
  let demas = 0;
  for (let d = 0; d < 7; d++) {
    if (riegaEl(m, d)) {
      demas += Math.max(0, seguidos - max);
      seguidos = 0;
    } else seguidos++;
  }
  return demas + Math.max(0, seguidos + despues - max);
}
const secosAlPartir = (m: number) => (m ? Math.log2(m & -m) : 7);

/** El primero con el puntaje más bajo, comparando los puntajes elemento a elemento. */
function mejorMascara(opciones: number[], puntaje: (m: number) => number[]): number {
  let mejor = opciones[0];
  let pMejor = puntaje(mejor);
  for (const m of opciones.slice(1)) {
    const p = puntaje(m);
    const i = p.findIndex((x, k) => Math.abs(x - pMejor[k]) > 1e-9);
    if (i >= 0 && p[i] < pMejor[i]) [mejor, pMejor] = [m, p];
  }
  return mejor;
}

/**
 * Días de riego de los bloques de un sector con la misma cantidad (todos los de
 * un grupo descansan el mismo día). El descanso de cada grupo va donde la semana está más cargada,
 * para que ningún día junte todo el riego; a igual carga, el fin de semana.
 */
function repartirDescansos(bloques: BloqueAuto[], r: RiegosSemana): Map<string, number> {
  const grupos = new Map<string, { n: number; peso: number }>();
  for (const b of bloques) {
    const k = grupoDe(r, b);
    const g = grupos.get(k) ?? { n: diasDeRiego(r, b), peso: 0 };
    g.peso += b.horasNormales * b.caudalLs;
    grupos.set(k, g);
  }
  const carga = new Array<number>(7).fill(0);
  const out = new Map<string, number>();
  const orden = [...grupos.entries()].sort(([ka, a], [kb, b]) => b.peso - a.peso || ka.localeCompare(kb));
  for (const [k, g] of orden) {
    const mascara = mejorMascara(MASCARAS.filter((m) => veces(m) === g.n), (m) => [
      // La semana se repite: los secos del domingo siguen con los del lunes.
      secosDeMas(m, 0, secosAlPartir(m) % 7, r.maxSecos),
      carga.reduce((a, c, d) => a + (c + (riegaEl(m, d) ? g.peso : 0)) ** 2, 0),
      Number(riegaEl(m, 6)),
      Number(riegaEl(m, 5)),
    ]);
    for (let d = 0; d < 7; d++) if (riegaEl(mascara, d)) carga[d] += g.peso;
    out.set(k, mascara);
  }
  return out;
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
  const descansos =
    e.modo === "semanal" && e.riegosSemana
      ? repartirDescansos(e.bloques.filter((b) => !filtro || filtro.has(b.id)), e.riegosSemana)
      : null;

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

    // Riego largo: el día `próximo` (calculado, o fijado a mano) si cae en la
    // semana (o vencido hasta 7 días antes → primer día de la semana).
    const rl = e.riegoLargo[b.id];
    const prox = rl?.proximo;
    let largoIdx: number | null = null;
    if (prox) {
      if (prox >= lunes && prox <= domingo) largoIdx = diasEntre(lunes, prox);
      else if (prox < lunes && diasEntre(prox, lunes) <= 7) largoIdx = 0;
    }

    if (e.modo === "semanal" && descansos && e.riegosSemana) {
      const grupo = descansos.get(grupoDe(e.riegosSemana, b))!;
      const { maxSecos } = e.riegosSemana;
      const n = diasDeRiego(e.riegosSemana, b);
      const enRango = [0, 1, 2, 3, 4, 5, 6].filter((d) => dias[d] >= desde && dias[d] <= hasta);
      const cuenta = (m: number) => enRango.filter((d) => riegaEl(m, d)).length;
      // Con el rango cortado, a los días que quedan les tocan los riegos que ahí caen, no los de toda la semana.
      const meta = enRango.length === 7 ? n : cuenta(grupo);
      // Días sin riego que ya lleva al llegar el lunes (sin dato reciente no se inventa).
      const desdeUltimo = ur ? diasEntre(ur, lunes) - 1 : null;
      const antes = desdeUltimo !== null && desdeUltimo >= 0 && desdeUltimo < 7 ? desdeUltimo : 0;
      const fijo = (d: number): boolean | null =>
        !abierto(d) ? (prev[d] ?? 0) > 0 : d === largoIdx ? true : null;
      const opciones = MASCARAS.filter((m) => dias.every((_, d) => fijo(d) === null || fijo(d) === riegaEl(m, d)));
      const mascara = mejorMascara(opciones, (m) => [
        secosDeMas(m, antes, secosAlPartir(grupo) % 7, maxSecos),
        Math.abs(cuenta(m) - meta),
        veces(m ^ grupo),
      ]);
      for (let d = 0; d < 7; d++) {
        if (!abierto(d) || !riegaEl(mascara, d) || b.horasNormales <= 0) continue;
        fila[d] = b.horasNormales;
        filaOrigen[d] = "auto";
      }
    } else if (e.modo === "frecuencia") {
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
    // En "semanal" el fin de semana ya entró en el reparto.
    if (e.modo !== "semanal") evitarFinDeSemana(fila, filaOrigen, abierto);

    if (largoIdx !== null && abierto(largoIdx)) {
      const h = rl.horas ?? (b.horasNormales ? b.horasNormales * 2 : null);
      if (h != null) {
        fila[largoIdx] = h;
        filaOrigen[largoIdx] = "auto";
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
