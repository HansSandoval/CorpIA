/**
 * Riego que se hizo sin que hubiera nada planificado ese día (típicamente: lo
 * que trae el informe del ICC en un día sin plan). En «Riego automatizado» se
 * muestra aparte, en una fila «sin planificar» debajo del bloque, y no entra
 * en el cumplimiento (ver `comparacionRiego.ts`: `regadoFueraDePlan`).
 */
import type { ComparacionCelda, ResumenBloqueComparacion } from "../api/types";

/** Un día en que el bloque regó sin que hubiera plan. */
export const regoSinPlan = (c: ComparacionCelda | null | undefined): c is ComparacionCelda =>
  !!c && c.estado === "sin_plan" && c.regado > 0;

export interface SinPlanificarBloque {
  /** El bloque tuvo al menos un día regado sin plan. */
  hay: boolean;
  /** Horas regadas en días que tenían plan (lo que suma la fila principal). */
  regadoConPlan: number;
  /** Horas regadas en días sin plan (lo que suma la fila «sin planificar»). */
  regadoSinPlan: number;
}

const r1 = (n: number) => Math.round(n * 10) / 10;

export function sinPlanificarDe(res: ResumenBloqueComparacion | undefined): SinPlanificarBloque {
  if (!res) return { hay: false, regadoConPlan: 0, regadoSinPlan: 0 };
  const sinPlan = r1(res.dias.filter(regoSinPlan).reduce((a, d) => a + d.regado, 0));
  return {
    hay: res.dias.some(regoSinPlan),
    regadoConPlan: r1(Math.max(0, res.regadoTotal - sinPlan)),
    regadoSinPlan: sinPlan,
  };
}
