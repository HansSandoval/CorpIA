/**
 * Constantes y utilidades del plan de riego compartidas entre los hooks de
 * `planificacion/hooks/` y `GrillaSemanas`. Sin JSX, sin estado — solo forma
 * de datos (ver PLANIFICACION_DISEÑO.md §4.1).
 */
import { SECTORES } from "@/api";
import type {
  AutoPlanResultado,
  Bloque,
  OrigenCelda,
  PlanSemana,
  PlanSemanaInput,
} from "@/api";

export { SECTORES };

export const nulos = <T = number | null>(): T[] => new Array(7).fill(null) as T[];

export type ResultadoSemana = { lunes: string; res: AutoPlanResultado };
export type Grupo = { sector: string; bloques: Bloque[] };

/** El plan tal como se manda (la versión la pone quien guarda). */
export const aInput = (p: PlanSemana): PlanSemanaInput => ({
  lunes: p.lunes,
  et0: p.et0,
  et0Real: p.et0Real,
  lluvia: p.lluvia,
  horas: p.horas,
  origen: p.origen,
  riegoLargoDia: p.riegoLargoDia,
  config: p.config,
  anotaciones: p.anotaciones,
  horasDisponiblesPorSector: p.horasDisponiblesPorSector,
});

export function mergeAuto(
  p: PlanSemana,
  res: AutoPlanResultado,
  modo: "reemplazar" | "conservar",
  bloques: Bloque[],
): PlanSemana {
  const horas: Record<string, (number | null)[]> = {};
  const origen: Record<string, (OrigenCelda | null)[]> = {};
  for (const b of bloques) {
    const fh = [...(res.horas[b.id] ?? p.horas[b.id] ?? nulos())];
    const fo = [...(res.origen[b.id] ?? p.origen[b.id] ?? nulos<OrigenCelda | null>())];
    if (modo === "conservar") {
      for (let d = 0; d < 7; d++) {
        if (p.origen[b.id]?.[d] === "manual") {
          fh[d] = p.horas[b.id]?.[d] ?? null;
          fo[d] = p.origen[b.id]?.[d] ?? null;
        }
      }
    }
    horas[b.id] = fh;
    origen[b.id] = fo;
  }
  return { ...p, horas, origen, riegoLargoDia: { ...p.riegoLargoDia, ...res.riegoLargoDia } };
}
