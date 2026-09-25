// GENERADO desde backend/src/riego/cumplimiento.logic.ts por scripts/portar-logica-backend.cjs — no editar acá.
/**
 * Indicadores de precisión del riego — puro. Toma una comparación plan vs.
 * real (`comparacion.logic.ts`) y la resume para el campo, cada sector, los
 * bloques con problemas y la tendencia semanal. Lo usan la pantalla de riego,
 * el resumen ejecutivo, el correo y el PDF: todos ven los mismos números.
 *
 * Solo cuentan los días evaluables (con plan y ya cerrados): un día
 * `pendiente` o `sin_plan` no mejora ni empeora el cumplimiento.
 *
 * Port en `frontend/src/lib/cumplimientoRiego.ts` (modo mock) — misma lógica.
 */
import {
  UMBRAL_CUMPLIMIENTO_ATENCION,
  UMBRAL_CUMPLIMIENTO_OK,
  type BloqueCritico,
  type ComparacionCelda,
  type EstadoCumplimiento,
  type IndicadoresBase,
  type IndicadoresCumplimiento,
  type SectorCumplimiento,
  type Semaforo,
  type SemanaCumplimiento,
} from "@/api/types";
import { esEvaluable, resumirBloque, type ComparacionBase } from "./comparacionRiego";

/** Lo que hace falta saber de cada bloque para pasar horas a mm y m³. */
export interface InfoBloque {
  codigo: string;
  sector: string;
  ppSistemaMmh: number;
  caudalLs: number;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
const pct = (a: number, b: number) => (b > 0 ? round1((a / b) * 100) : null);

export function semaforoDe(cumplimientoPct: number | null): Semaforo {
  if (cumplimientoPct == null) return "sin_datos";
  if (cumplimientoPct >= UMBRAL_CUMPLIMIENTO_OK) return "ok";
  if (cumplimientoPct >= UMBRAL_CUMPLIMIENTO_ATENCION) return "atencion";
  return "critico";
}

/** Indicadores base sobre un conjunto de celdas. */
export function indicadoresBase(celdas: ComparacionCelda[]): IndicadoresBase {
  let diasEvaluados = 0;
  let diasOk = 0;
  let diasNoRegados = 0;
  let diasBajo = 0;
  let diasSobre = 0;
  let horasPlan = 0;
  let horasRegadas = 0;
  for (const c of celdas) {
    if (!esEvaluable(c.estado)) continue;
    diasEvaluados++;
    horasPlan += c.planificado;
    horasRegadas += c.regado;
    if (c.estado === "ok") diasOk++;
    else if (c.estado === "no_regado") diasNoRegados++;
    else if (c.estado === "bajo") diasBajo++;
    else if (c.estado === "sobre") diasSobre++;
  }
  const cumplimientoPct = pct(diasOk, diasEvaluados);
  return {
    diasEvaluados,
    diasOk,
    cumplimientoPct,
    horasPlan: round1(horasPlan),
    horasRegadas: round1(horasRegadas),
    desviacionPct: horasPlan > 0 ? round1(((horasRegadas - horasPlan) / horasPlan) * 100) : null,
    diasNoRegados,
    diasBajo,
    diasSobre,
    semaforo: semaforoDe(cumplimientoPct),
  };
}

const ESTADOS: EstadoCumplimiento[] = ["ok", "bajo", "sobre", "no_regado", "sin_plan", "pendiente"];

/** Gravedad para ordenar los bloques críticos: un día sin regar pesa más que uno fuera de margen. */
const gravedad = (b: BloqueCritico) => b.diasNoRegados * 3 + b.diasFuera + Math.abs(b.desviacionPct ?? 0) / 10;

export function indicadores(comp: ComparacionBase, bloques: InfoBloque[]): IndicadoresCumplimiento {
  const info = new Map(bloques.map((b) => [b.codigo, b]));
  const todas = comp.bloques.flatMap((b) => b.dias);
  const base = indicadoresBase(todas);

  let mmPlan = 0;
  let mmRegados = 0;
  let m3Plan = 0;
  let m3Regados = 0;
  let horasFueraDePlan = 0;
  let diasPendientes = 0;
  for (const c of todas) {
    const b = info.get(c.bloqueId);
    if (c.estado === "pendiente") diasPendientes++;
    if (c.estado === "sin_plan") horasFueraDePlan += c.regado;
    if (!b || !esEvaluable(c.estado)) continue;
    mmPlan += c.planificado * b.ppSistemaMmh;
    mmRegados += c.regado * b.ppSistemaMmh;
    // L/s × 3600 s/h ÷ 1000 L/m³ = 3,6 m³ por hora de riego y L/s de caudal.
    m3Plan += c.planificado * b.caudalLs * 3.6;
    m3Regados += c.regado * b.caudalLs * 3.6;
  }

  const bloquesPorEstado = Object.fromEntries(ESTADOS.map((e) => [e, 0])) as Record<EstadoCumplimiento, number>;
  for (const b of comp.bloques) bloquesPorEstado[b.estado]++;

  const sectores = new Map<string, { bloques: number; celdas: ComparacionCelda[] }>();
  for (const b of comp.bloques) {
    const sector = info.get(b.bloqueId)?.sector ?? "—";
    const s = sectores.get(sector) ?? { bloques: 0, celdas: [] };
    s.bloques++;
    s.celdas.push(...b.dias);
    sectores.set(sector, s);
  }
  const porSector: SectorCumplimiento[] = [...sectores.entries()]
    .sort(([a], [b]) => a.localeCompare(b, "es", { numeric: true }))
    .map(([sector, s]) => ({ sector, bloques: s.bloques, ...indicadoresBase(s.celdas) }));

  const criticos: BloqueCritico[] = comp.bloques
    .filter((b) => esEvaluable(b.estado) && b.estado !== "ok")
    .map((b) => {
      const ib = indicadoresBase(b.dias);
      return {
        bloqueId: b.bloqueId,
        sector: info.get(b.bloqueId)?.sector ?? "—",
        estado: b.estado,
        desviacionPct: b.desviacionPct,
        diasNoRegados: ib.diasNoRegados,
        diasFuera: ib.diasBajo + ib.diasSobre,
        horasPlan: b.planEvaluado,
        horasRegadas: b.regadoEvaluado,
      };
    })
    .sort((a, b) => gravedad(b) - gravedad(a));

  return {
    ...base,
    mmPlan: round1(mmPlan),
    mmRegados: round1(mmRegados),
    m3Plan: Math.round(m3Plan),
    m3Regados: Math.round(m3Regados),
    horasFueraDePlan: round1(horasFueraDePlan),
    diasPendientes,
    bloquesPorEstado,
    porSector,
    criticos,
  };
}

/** Sub-rango `[desde, hasta]` de una comparación, con los resúmenes por bloque recalculados. */
export function recortar(comp: ComparacionBase, desde: string, hasta: string): ComparacionBase {
  return {
    desde,
    hasta,
    margen: comp.margen,
    bloques: comp.bloques.map((b) =>
      resumirBloque(
        b.bloqueId,
        b.dias.filter((d) => d.fecha >= desde && d.fecha <= hasta),
      ),
    ),
  };
}

/** Indicadores base por semana (lunes a domingo) dentro de la comparación. */
export function tendenciaSemanal(
  comp: ComparacionBase,
  semanas: { lunes: string; domingo: string; numero: number }[],
): SemanaCumplimiento[] {
  return semanas.map((s) => {
    const celdas = comp.bloques.flatMap((b) => b.dias.filter((d) => d.fecha >= s.lunes && d.fecha <= s.domingo));
    return {
      lunes: s.lunes,
      numero: s.numero,
      simulado: celdas.some((c) => c.fuente === "simulado"),
      ...indicadoresBase(celdas),
    };
  });
}
