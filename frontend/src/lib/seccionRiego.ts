// GENERADO desde backend/src/resumen/secciones/riego.logic.ts por scripts/portar-logica-backend.cjs — no editar acá.
/**
 * Sección "Riego" del resumen ejecutivo — puro: de los indicadores de
 * cumplimiento al modelo genérico (KPIs, alertas, series, tablas).
 * Port en `frontend/src/lib/seccionRiego.ts` (modo mock) — misma lógica.
 */
import type {
  DatosResumenRiego,
  EstadoCumplimiento,
  IndicadoresCumplimiento,
  SeccionResumen,
  SemanaCumplimiento,
  TonoReporte,
} from "@/api/types";
import { UMBRAL_CUMPLIMIENTO_OK } from "@/api/types";
import { num, pct, pctSigno, tonoDe, tonoDesviacion } from "./formatoResumen";

export const ETIQUETA_ESTADO: Record<EstadoCumplimiento, string> = {
  ok: "Dentro de margen",
  bajo: "Bajo plan",
  sobre: "Sobre plan",
  no_regado: "Sin regar",
  sin_plan: "Sin plan",
  pendiente: "Pendiente",
};

const TONO_ESTADO: Record<EstadoCumplimiento, TonoReporte> = {
  ok: "ok",
  bajo: "atencion",
  sobre: "atencion",
  no_regado: "critico",
  sin_plan: "neutro",
  pendiente: "neutro",
};

export interface EntradaSeccionRiego {
  indicadores: IndicadoresCumplimiento;
  tendencia: SemanaCumplimiento[];
  riegoLargoAtrasados: { bloqueId: string; diasAtraso: number }[];
  /** Margen de tolerancia en % (6). */
  margenPct: number;
  simulado: boolean;
  bloquesTotal: number;
}

export function construirSeccionRiego(e: EntradaSeccionRiego): SeccionResumen<DatosResumenRiego> {
  const i = e.indicadores;
  const m = e.margenPct;
  const fueraDeMargen = i.criticos.length;
  const sinDatos = i.diasEvaluados === 0;

  const titular = sinDatos
    ? "Sin riegos planificados que evaluar en la semana."
    : `${pct(i.cumplimientoPct)} de los riegos dentro de ±${m}% del plan` +
      (fueraDeMargen ? ` · ${fueraDeMargen} ${fueraDeMargen === 1 ? "bloque requiere" : "bloques requieren"} atención` : " · todos los bloques al día");

  const kpis: SeccionResumen["kpis"] = [
    {
      etiqueta: "Cumplimiento del plan",
      valor: pct(i.cumplimientoPct),
      detalle: sinDatos ? "sin riegos evaluables" : `${num(i.diasOk)} de ${num(i.diasEvaluados)} riegos dentro de ±${m}%`,
      tono: tonoDe(i.semaforo),
    },
    {
      etiqueta: "Agua aplicada vs. plan",
      valor: pctSigno(i.desviacionPct),
      detalle: `${num(i.horasRegadas, 1)} h de ${num(i.horasPlan, 1)} h planificadas`,
      tono: tonoDesviacion(i.desviacionPct, m),
    },
    {
      etiqueta: "Volumen aplicado",
      valor: num(i.m3Regados),
      unidad: "m³",
      detalle: `plan ${num(i.m3Plan)} m³`,
      tono: "neutro",
    },
    {
      etiqueta: "Riegos no realizados",
      valor: num(i.diasNoRegados),
      detalle: i.diasNoRegados ? "días con plan y sin riego" : "ninguno",
      tono: i.diasNoRegados ? "critico" : sinDatos ? "neutro" : "ok",
    },
    {
      etiqueta: "Bloques fuera de margen",
      valor: num(fueraDeMargen),
      unidad: `/ ${e.bloquesTotal}`,
      detalle: `${num(i.diasBajo)} riegos bajo plan · ${num(i.diasSobre)} sobre plan`,
      tono: fueraDeMargen ? (fueraDeMargen > e.bloquesTotal * 0.2 ? "critico" : "atencion") : sinDatos ? "neutro" : "ok",
    },
    {
      etiqueta: "Riego largo atrasado",
      valor: num(e.riegoLargoAtrasados.length),
      unidad: "bloques",
      detalle: e.riegoLargoAtrasados.length
        ? `máx. ${Math.max(...e.riegoLargoAtrasados.map((x) => x.diasAtraso))} días de atraso`
        : "al día",
      tono: e.riegoLargoAtrasados.length ? "atencion" : "ok",
    },
  ];

  const alertas: string[] = [];
  for (const c of i.criticos.slice(0, 4)) {
    const partes: string[] = [];
    if (c.diasNoRegados) partes.push(`${c.diasNoRegados} ${c.diasNoRegados === 1 ? "riego no realizado" : "riegos no realizados"}`);
    if (c.diasFuera) partes.push(`${c.diasFuera} fuera de ±${m}%`);
    partes.push(`agua ${pctSigno(c.desviacionPct)} vs. plan`);
    alertas.push(`Bloque ${c.bloqueId} (sector ${c.sector}): ${partes.join(", ")}.`);
  }
  for (const s of i.porSector) {
    if (s.cumplimientoPct != null && s.cumplimientoPct < UMBRAL_CUMPLIMIENTO_OK && s.diasEvaluados >= 3) {
      alertas.push(`Sector ${s.sector}: cumplimiento ${pct(s.cumplimientoPct)} (${s.diasOk} de ${s.diasEvaluados} riegos).`);
    }
  }
  if (e.riegoLargoAtrasados.length) {
    const lista = e.riegoLargoAtrasados.slice(0, 5).map((x) => x.bloqueId).join(", ");
    alertas.push(`Riego largo atrasado en ${e.riegoLargoAtrasados.length} bloques (${lista}${e.riegoLargoAtrasados.length > 5 ? "…" : ""}).`);
  }
  if (i.horasFueraDePlan > 0) alertas.push(`${num(i.horasFueraDePlan, 1)} h regadas en días sin plan.`);

  const etiquetas = e.tendencia.map((s) => `S${s.numero}`);
  const series: SeccionResumen["series"] = [
    {
      titulo: "Cumplimiento semanal",
      nombre: "Cumplimiento",
      unidad: "%",
      etiquetas,
      valores: e.tendencia.map((s) => s.cumplimientoPct),
      meta: UMBRAL_CUMPLIMIENTO_OK,
    },
    {
      titulo: "Horas regadas vs. planificadas",
      nombre: "Regado",
      unidad: "h",
      etiquetas,
      valores: e.tendencia.map((s) => (s.diasEvaluados ? s.horasRegadas : null)),
      comparar: { nombre: "Plan", valores: e.tendencia.map((s) => (s.diasEvaluados ? s.horasPlan : null)) },
    },
  ];

  const tablas: SeccionResumen["tablas"] = [
    {
      titulo: "Cumplimiento por sector",
      columnas: [
        { titulo: "Sector", alinear: "izq" },
        { titulo: "Bloques" },
        { titulo: "Cumplimiento" },
        { titulo: "Horas plan" },
        { titulo: "Horas regadas" },
        { titulo: "Desviación" },
        { titulo: "Sin regar" },
      ],
      filas: i.porSector.map((s) => ({
        celdas: [
          s.sector,
          num(s.bloques),
          pct(s.cumplimientoPct),
          num(s.horasPlan, 1),
          num(s.horasRegadas, 1),
          pctSigno(s.desviacionPct),
          num(s.diasNoRegados),
        ],
        tono: tonoDe(s.semaforo),
      })),
    },
  ];
  if (i.criticos.length) {
    tablas.push({
      titulo: "Bloques que requieren atención",
      columnas: [
        { titulo: "Bloque", alinear: "izq" },
        { titulo: "Sector", alinear: "izq" },
        { titulo: "Estado", alinear: "izq" },
        { titulo: "Plan (h)" },
        { titulo: "Regado (h)" },
        { titulo: "Desviación" },
        { titulo: "Sin regar" },
        { titulo: `Fuera ±${m}%` },
      ],
      filas: i.criticos.slice(0, 12).map((c) => ({
        celdas: [
          c.bloqueId,
          c.sector,
          ETIQUETA_ESTADO[c.estado],
          num(c.horasPlan, 1),
          num(c.horasRegadas, 1),
          pctSigno(c.desviacionPct),
          num(c.diasNoRegados),
          num(c.diasFuera),
        ],
        tono: TONO_ESTADO[c.estado],
      })),
    });
  }

  return {
    id: "riego",
    titulo: "Riego",
    semaforo: i.semaforo,
    titular,
    simulado: e.simulado,
    kpis,
    alertas,
    series,
    tablas,
    datos: { indicadores: i, tendencia: e.tendencia, riegoLargoAtrasados: e.riegoLargoAtrasados },
  };
}
