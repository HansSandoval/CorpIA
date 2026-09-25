/**
 * Motor de la comparación plan vs. riego real — puro. Cruza, día a día y
 * bloque a bloque, lo planificado (`PlanSemana.horas`) con lo efectivamente
 * regado (`registro_riego` — hoy cargado a mano, más adelante también desde
 * el informe .xls del ICC o `/api/accumulation/valves` de su API REST).
 *
 * Estado por celda:
 *   sin_plan  — ese día no había nada planificado para ese bloque (no cuenta
 *               para el estado agregado del bloque).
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
} from "../contracts";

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
}

const round1 = (n: number) => Math.round(n * 10) / 10;

// Del peor al mejor — el estado agregado del bloque es el peor de sus días
// con plan. `sin_plan` no participa (se filtra antes).
const PRIORIDAD: EstadoCumplimiento[] = ["no_regado", "bajo", "sobre", "ok"];

function estadoCelda(planificado: number | null, regado: number, margen: number): EstadoCumplimiento {
  if (planificado == null || planificado <= 0) return "sin_plan";
  if (regado <= 0) return "no_regado";
  const diff = (regado - planificado) / planificado;
  if (Math.abs(diff) <= margen) return "ok";
  return diff < 0 ? "bajo" : "sobre";
}

function peorEstado(estados: EstadoCumplimiento[]): EstadoCumplimiento {
  if (!estados.length) return "sin_plan";
  return estados.reduce((peor, e) => (PRIORIDAD.indexOf(e) < PRIORIDAD.indexOf(peor) ? e : peor));
}

export function compararRiego(e: EntradaComparacion): ComparacionRiego {
  const margen = e.margen ?? MARGEN_CUMPLIMIENTO;

  const bloques: ResumenBloqueComparacion[] = e.bloques.map((bloqueId) => {
    const dias: ComparacionCelda[] = e.fechas.map((fecha, i) => {
      const planificado = e.planificado[bloqueId]?.[i] ?? null;
      const reg = e.regado[bloqueId]?.[i] ?? null;
      const regado = reg?.horas ?? 0;
      const estado = estadoCelda(planificado, regado, margen);
      return {
        bloqueId,
        fecha,
        planificado: planificado ?? 0,
        regado,
        fuente: reg?.fuente ?? null,
        estado,
      };
    });
    const conPlan = dias.filter((d) => d.estado !== "sin_plan");
    return {
      bloqueId,
      dias,
      planificadoTotal: round1(dias.reduce((a, d) => a + d.planificado, 0)),
      regadoTotal: round1(dias.reduce((a, d) => a + d.regado, 0)),
      estado: peorEstado(conPlan.map((d) => d.estado)),
    };
  });

  return {
    desde: e.fechas[0] ?? "",
    hasta: e.fechas[e.fechas.length - 1] ?? "",
    margen,
    bloques,
  };
}
