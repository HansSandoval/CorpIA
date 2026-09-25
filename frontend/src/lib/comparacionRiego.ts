// GENERADO desde backend/src/riego/comparacion.logic.ts por scripts/portar-logica-backend.cjs — no editar acá.
/**
 * Motor de la comparación plan vs. riego real — puro. Cruza, día a día y
 * bloque a bloque, lo planificado (`PlanSemana.horas`) con lo efectivamente
 * regado (`registro_riego` — hoy cargado a mano, más adelante también desde
 * el informe .xls del ICC o `/api/accumulation/valves` de su API REST).
 *
 * Estado por celda:
 *   sin_plan  — ese día no había nada planificado para ese bloque (no cuenta
 *               para el estado agregado del bloque).
 *   pendiente — había plan pero el día es hoy o futuro y aún no hay registro:
 *               todavía no se puede evaluar (tampoco cuenta para el agregado).
 *   no_regado — había plan pero no hay ningún registro de riego ese día.
 *   ok        — el regado cae dentro de ±`margen` del planificado.
 *   bajo      — se regó por debajo del margen.
 *   sobre     — se regó por encima del margen.
 *
 * Port de `frontend/src/lib/comparacionRiego.ts` — misma lógica, duplicación
 * deliberada (como `plan-auto.logic.ts` / `planAuto.ts`).
 */
import {
  MARGEN_CUMPLIMIENTO,
  type ComparacionCelda,
  type ComparacionRiego,
  type EstadoCumplimiento,
  type FuenteRegistro,
  type ResumenBloqueComparacion,
} from "@/api/types";

export interface RegadoDia {
  horas: number;
  fuente: FuenteRegistro;
}

export interface EntradaComparacion {
  fechas: string[]; // rango de días ISO, en orden
  bloques: string[]; // bloqueIds a incluir
  planificado: Record<string, (number | null)[]>; // bloqueId -> horas por día (mismo orden que `fechas`)
  regado: Record<string, (RegadoDia | null)[]>; // bloqueId -> registro real por día
  margen?: number;
  /** Fecha de hoy (ISO). Días con plan desde hoy en adelante y sin registro quedan `pendiente`. */
  hoy?: string;
}

/** La comparación sin los indicadores agregados (esos necesitan datos de los bloques — ver `cumplimiento.logic.ts`). */
export type ComparacionBase = Omit<ComparacionRiego, "indicadores" | "simulado">;

const round1 = (n: number) => Math.round(n * 10) / 10;

// Del peor al mejor — el estado agregado del bloque es el peor de sus días
// evaluables. `sin_plan` y `pendiente` no participan (se filtran antes).
const PRIORIDAD: EstadoCumplimiento[] = ["no_regado", "bajo", "sobre", "ok"];

/** ¿El estado de la celda entra en la evaluación de precisión? */
export const esEvaluable = (e: EstadoCumplimiento) => e !== "sin_plan" && e !== "pendiente";

function estadoCelda(
  planificado: number | null,
  regado: number,
  margen: number,
  fecha: string,
  hoy?: string,
): EstadoCumplimiento {
  if (planificado == null || planificado <= 0) return "sin_plan";
  if (regado <= 0) return hoy && fecha >= hoy ? "pendiente" : "no_regado";
  const diff = (regado - planificado) / planificado;
  if (Math.abs(diff) <= margen + 1e-9) return "ok";
  return diff < 0 ? "bajo" : "sobre";
}

function peorEstado(estados: EstadoCumplimiento[]): EstadoCumplimiento {
  const evaluables = estados.filter(esEvaluable);
  if (!evaluables.length) return estados.includes("pendiente") ? "pendiente" : "sin_plan";
  return evaluables.reduce((peor, e) => (PRIORIDAD.indexOf(e) < PRIORIDAD.indexOf(peor) ? e : peor));
}

/** Arma el resumen de un bloque a partir de sus celdas (sirve también para recortes por semana). */
export function resumirBloque(bloqueId: string, dias: ComparacionCelda[]): ResumenBloqueComparacion {
  const evaluables = dias.filter((d) => esEvaluable(d.estado));
  const planEvaluado = round1(evaluables.reduce((a, d) => a + d.planificado, 0));
  const regadoEvaluado = round1(evaluables.reduce((a, d) => a + d.regado, 0));
  return {
    bloqueId,
    dias,
    planificadoTotal: round1(dias.reduce((a, d) => a + d.planificado, 0)),
    regadoTotal: round1(dias.reduce((a, d) => a + d.regado, 0)),
    estado: peorEstado(dias.map((d) => d.estado)),
    planEvaluado,
    regadoEvaluado,
    desviacionPct: planEvaluado > 0 ? round1(((regadoEvaluado - planEvaluado) / planEvaluado) * 100) : null,
    regadoFueraDePlan: round1(dias.filter((d) => d.estado === "sin_plan").reduce((a, d) => a + d.regado, 0)),
  };
}

export function compararRiego(e: EntradaComparacion): ComparacionBase {
  const margen = e.margen ?? MARGEN_CUMPLIMIENTO;

  const bloques = e.bloques.map((bloqueId) => {
    const dias: ComparacionCelda[] = e.fechas.map((fecha, i) => {
      const planificado = e.planificado[bloqueId]?.[i] ?? null;
      const reg = e.regado[bloqueId]?.[i] ?? null;
      const regado = reg?.horas ?? 0;
      return {
        bloqueId,
        fecha,
        planificado: planificado ?? 0,
        regado,
        fuente: reg?.fuente ?? null,
        estado: estadoCelda(planificado, regado, margen, fecha, e.hoy),
      };
    });
    return resumirBloque(bloqueId, dias);
  });

  return {
    desde: e.fechas[0] ?? "",
    hasta: e.fechas[e.fechas.length - 1] ?? "",
    margen,
    bloques,
  };
}
