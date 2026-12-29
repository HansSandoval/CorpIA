/**
 * Implementación mock de la API — arma los DTOs desde `src/data/excel-data.json`.
 * Cuando el backend NestJS devuelva los mismos DTOs, `api/index.ts` deja de
 * llamar acá.
 */
import { EXCEL, MES_NUM, NUM_MES } from "@/data/excel";
import { diasEntre, semanaDe, sumarDias } from "@/lib/semana";
import { calcularSemana } from "@/lib/reposicion";
import { compararRiego, type RegadoDia } from "@/lib/comparacionRiego";
import { indicadores, recortar, tendenciaSemanal, type InfoBloque } from "@/lib/cumplimientoRiego";
import { simularHoras } from "@/lib/simuladorRiego";
import { construirSeccionRiego } from "@/lib/seccionRiego";
import { construirSeccionClima } from "@/lib/seccionClima";
import { generarPlanAuto, type RiegoLargoAuto } from "@/lib/planAuto";
import { ApiError } from "./client";
import {
  armarTurnos,
  corteDeCadena,
  encadenarDias,
  generarProgramaDiario,
  horasDelDia,
  horasDesde,
  turnosAGuardar,
  type DiaEncadenado,
  type DiaPorEncadenar,
} from "@/lib/programaDiario";
import { PRODUCTOS_FERT } from "@/lib/fertilizacion";
import { INICIO_DIA, NOTA_PROGRAMA_DIARIO_DEFECTO, SECTORES, zonaDe } from "./types";
import {
  guardarAyuda,
  guardarEto,
  guardarFert,
  guardarPlan,
  guardarProgramaDiario,
  guardarRiegoLargo,
  leerAyuda,
  leerEto,
  leerFert,
  leerPlan,
  leerProgramaDiario,
  leerRiegoLargo,
  ultimosRiegosSemana,
  type PlanGuardado,
} from "@/lib/planStore";
import type {
  AutoPlanRequest,
  AutoPlanResultado,
  AyudaContextual,
  Bloque,
  Campo,
  CaudalimetroMes,
  ClimaDia,
  CargaIcc,
  ComparacionRiego,
  ResultadoCargaIcc,
  RiegoIccDia,
  ControlHeladas,
  MesRegistro,
  EtoHistorico,
  EtoHistoricoInput,
  EtoHistoricoMes,
  Plantilla,
  PlanSemana,
  PlanSemanaInput,
  ProgramaDiario,
  ProgramaDiarioAutoRequest,
  ProgramaDiarioAutoResultado,
  ProgramaDiarioInput,
  RegistroDia,
  RegistroMes,
  ResumenCampo,
  RiegoLargoBloque,
  SemanaDatos,
  EnviarResumenResultado,
  ResumenEjecutivo,
  SemanaCumplimiento,
  FertAjustesInput,
  ResultadoImportacionFert,
  FertAplicacion,
  FertAplicacionInput,
  FertProgramaInput,
  FertSector,
  Fertilizacion,
} from "./types";
import { MARGEN_CUMPLIMIENTO } from "./types";

const CAMPO_ID = "la-redonda";
const CICLO_LARGO = EXCEL.meta.dias_ciclo_riego_largo || 15;
// Fecha local (Chile), no UTC — ver `@/lib/semana` `isoHoy()`.
const hoy = () => {
  const d = new Date();
  const mes = String(d.getMonth() + 1).padStart(2, "0");
  const dia = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mes}-${dia}`;
};

// ---------------------------------------------------------------- campos
export function mockCampos(): Campo[] {
  return [{ id: CAMPO_ID, nombre: EXCEL.meta.fundo, cuenta: "455" }];
}

// --------------------------------------------------------------- bloques
/**
 * Los 4 bloques del sector Clonal, igual que en la base (migración
 * `20261030000000_bloques_clonal`). No vienen del Excel: sin orientación, sin plantilla
 * y sin horas normales (la planilla del fundo no las trae).
 */
const CLONAL: Bloque[] = [
  ["Proyecto(B1)", 7.57, 28.04],
  ["Proyecto(B2)", 5.89, 21.81],
  ["Proyecto(B3)", 6.22, 23.04],
  ["Proyecto(B4)", 7.61, 28.19],
].map(([codigo, ha, ls]) => ({
  id: codigo as string,
  codigo: codigo as string,
  campoId: CAMPO_ID,
  sector: "Clonal",
  orientacion: null,
  especie: "",
  variedad: "",
  anioPlantacion: null,
  superficieHa: ha as number,
  ppSistemaMmh: 1.333,
  horasNormales: null,
  mmPorRiego: 0,
  caudalLs: ls as number,
}));

export function mockBloques(campoId = CAMPO_ID): Bloque[] {
  return [...mockBloquesExcel(campoId), ...CLONAL.map((b) => ({ ...b, campoId }))];
}

function mockBloquesExcel(campoId: string): Bloque[] {
  return EXCEL.bloques.map((b) => ({
    id: b.codigo,
    codigo: b.codigo,
    campoId,
    sector: b.sector,
    orientacion: b.orientacion === "O" ? "O" : "P",
    especie: b.especie,
    variedad: b.variedad,
    anioPlantacion: b.anio_plantacion,
    superficieHa: b.superficie_ha,
    ppSistemaMmh: b.pp_sistema_mmh,
    horasNormales: b.horas_normales,
    mmPorRiego: b.mm_por_riego,
    caudalLs: b.caudal_lts_seg,
  }));
}

// ------------------------------------------------------------ plantillas
export function mockPlantillas(campoId = CAMPO_ID): Plantilla[] {
  return (["ORIENTE", "CENTRO", "PONIENTE"] as const).map((k) => {
    const p = EXCEL.plantillas[k];
    return {
      id: k,
      campoId,
      nombre: p.nombre || k,
      meses: p.meses.map((m) => ({
        mes: m.mes,
        mesNum: MES_NUM[m.mes] ?? 0,
        estadoFenologico: m.estado_fenologico,
        pctReposicion: m.pct_reposicion ?? 0,
        mmRiego: m.mm_riego_ha ?? 5.34,
        riegosLargos: m.riegos_largos,
        etoHistorico: m.et_prom_2023_25,
      })),
    };
  });
}

// ----------------------------------------------------- ETo histórico mes
export function mockEtoHistorico(): EtoHistoricoMes[] {
  return EXCEL.eto_historico_mensual.map((row) => {
    const porAnio: Record<string, number | null> = {};
    let promedio: number | null = null;
    for (const [k, v] of Object.entries(row)) {
      if (k === "mes") continue;
      if (k === "promedio") promedio = typeof v === "number" ? v : null;
      else porAnio[k] = typeof v === "number" ? v : null;
    }
    return { mes: row.mes, mesNum: MES_NUM[row.mes] ?? 0, porAnio, promedio };
  });
}

// ETo diaria aproximada de referencia (promedio mensual histórico ÷ días del mes).
function etoRefDia(iso: string): number | null {
  const [y, m] = iso.split("-").map(Number);
  const prom = mockEtoHistorico().find((e) => e.mesNum === m)?.promedio ?? null;
  if (prom == null) return null;
  const dias = new Date(y, m, 0).getDate();
  return Math.round((prom / dias) * 100) / 100;
}

// ----------------------------------------------- datos de una semana
/**
 * `et0` es el teórico (siempre el histórico); `et0Real` es lo medido de
 * verdad, hoy desde `clima_diario` del Excel, más adelante desde WiseConn/
 * DropControl (Fase 2, mismo shape). Sin dato = null ("–" en pantalla).
 */
export function mockSemanaDatos(lunesIso: string): SemanaDatos {
  const { dias } = semanaDe(lunesIso);
  const { et0, preci } = EXCEL.clima_diario;

  const et0Sem = dias.map((d) => etoRefDia(d));
  // `0` en la serie del Excel es su forma de decir "sin dato" (ver mockClimaDiario
  // más abajo, mismo criterio) — por eso `||` y no `??`.
  const et0RealSem = dias.map((d) => et0[d] || null);
  const lluviaSem = dias.map((d) => preci[d] ?? 0);

  const horas: Record<string, (number | null)[]> = {};
  for (const b of EXCEL.bloques) {
    const serie = EXCEL.registro_diario[b.codigo] ?? {};
    horas[b.codigo] = dias.map((d) => (d in serie ? serie[d] : null));
  }

  return { lunes: dias[0], dias, et0: et0Sem, et0Real: et0RealSem, lluvia: lluviaSem, horas };
}

// ---------------------------------------------------------- clima diario
export function mockClimaDiario(desde?: string, hasta?: string): ClimaDia[] {
  const { et0, preci } = EXCEL.clima_diario;
  return Object.keys(et0)
    .sort()
    .filter((f) => (!desde || f >= desde) && (!hasta || f <= hasta))
    .map((f) => ({ fecha: f, eto: et0[f] ? et0[f]! : null, precipitacionMm: preci[f] ?? null }));
}

// -------------------------------------------------------- registro riego
export function mockRegistroDiario(desde?: string, hasta?: string): RegistroDia[] {
  const out: RegistroDia[] = [];
  for (const [bloqueId, serie] of Object.entries(EXCEL.registro_diario)) {
    for (const [fecha, h] of Object.entries(serie)) {
      if (desde && fecha < desde) continue;
      if (hasta && fecha > hasta) continue;
      out.push({ fecha, bloqueId, horasRiego: h });
    }
  }
  return out.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.bloqueId.localeCompare(b.bloqueId));
}

export function mockRegistroMeses(): MesRegistro[] {
  const porMes = new Map<string, { bloques: Set<string>; horas: number }>();
  for (const [b, serie] of Object.entries(EXCEL.registro_diario)) {
    for (const [f, h] of Object.entries(serie)) {
      const e = porMes.get(f.slice(0, 7)) ?? { bloques: new Set<string>(), horas: 0 };
      if (h > 0) e.bloques.add(b);
      e.horas += h;
      porMes.set(f.slice(0, 7), e);
    }
  }
  return [...porMes.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([anioMes, e]) => ({ anioMes, bloquesConRiego: e.bloques.size, horas: Math.round(e.horas * 100) / 100 }));
}

export function mockRegistroMensual(anio?: number): RegistroMes[] {
  const bs = mockBloques();
  const ppById = new Map(bs.map((b) => [b.id, b.ppSistemaMmh]));
  const haById = new Map(bs.map((b) => [b.id, b.superficieHa]));
  const excelById = new Map(EXCEL.bloques.map((b) => [b.codigo, b]));

  const out: RegistroMes[] = [];
  for (const [bloqueId, meses] of Object.entries(EXCEL.registro_mensual)) {
    for (const [anioMes, agg] of Object.entries(meses)) {
      const [y, m] = anioMes.split("-").map(Number);
      if (anio && y !== anio) continue;
      const pp = ppById.get(bloqueId) ?? 2.67;
      const ha = haById.get(bloqueId) ?? null;
      const mmAplicados = Math.round(agg.horas * pp * 100) / 100;
      const m3Teoricos = ha != null ? Math.round(mmAplicados * ha * 100) / 10 : null;
      const mesKey = (NUM_MES[m] ?? "").slice(0, 3).toLowerCase();
      const m3Reales = excelById.get(bloqueId)?.m3_caudalimetro[mesKey] ?? null;
      out.push({ bloqueId, anioMes, horas: agg.horas, diasRegados: agg.dias, mmAplicados, m3Teoricos, m3Reales });
    }
  }
  return out.sort((a, b) => a.anioMes.localeCompare(b.anioMes) || a.bloqueId.localeCompare(b.bloqueId));
}

// ----------------------------------------------------------- riego largo
/**
 * `overrides`: bloqueId -> override manual. `proximo` fijado a mano gana
 * sobre el cálculo; `frecuenciaDias` cambia el ciclo (default `CICLO_LARGO`)
 * con el que se calcula `próximo = último + frecuencia` mientras no haya un
 * `proximo` fijado.
 */
export function mockRiegoLargo(campoId = CAMPO_ID): RiegoLargoBloque[] {
  const t = hoy();
  const overrides = leerRiegoLargo(campoId);
  return Object.entries(EXCEL.riego_largo).map(([bloqueId, rl]) => {
    const ov = overrides[bloqueId];
    const frecuenciaDias = ov?.frecuenciaDias ?? CICLO_LARGO;
    if (ov?.proximo) {
      return { bloqueId, ultimo: rl.ultimo, horas: rl.horas, frecuenciaDias, proximo: ov.proximo, diasParaProximo: diasEntre(t, ov.proximo) };
    }
    if (!rl.ultimo) {
      return { bloqueId, ultimo: null, horas: null, frecuenciaDias, proximo: null, diasParaProximo: null };
    }
    const proximo = sumarDias(rl.ultimo, frecuenciaDias);
    return {
      bloqueId,
      ultimo: rl.ultimo,
      horas: rl.horas,
      frecuenciaDias,
      proximo,
      diasParaProximo: diasEntre(t, proximo),
    };
  });
}

/**
 * Patch parcial: clave ausente en `patch` = no la toca, `null` explícito =
 * la borra (vuelve al calculado/default). Si ambas quedan en null se borra
 * la fila entera. Ver `backend/src/planificacion/plan-store.ts`.
 */
export function mockGuardarRiegoLargo(
  campoId = CAMPO_ID,
  bloqueId: string,
  patch: { proximo?: string | null; frecuenciaDias?: number | null },
): RiegoLargoBloque[] {
  const ov = leerRiegoLargo(campoId);
  const actual = ov[bloqueId] ?? { proximo: null, frecuenciaDias: null };
  const proximo = "proximo" in patch ? patch.proximo ?? null : actual.proximo;
  const frecuenciaDias = "frecuenciaDias" in patch ? patch.frecuenciaDias ?? null : actual.frecuenciaDias;
  if (proximo == null && frecuenciaDias == null) delete ov[bloqueId];
  else ov[bloqueId] = { proximo, frecuenciaDias };
  guardarRiegoLargo(campoId, ov);
  return mockRiegoLargo(campoId);
}

// --------------------------------------------------------------- resumen
export function mockResumen(anioMes?: string): ResumenCampo {
  const mensual = mockRegistroMensual();
  const mesesDatos = [...new Set(mensual.map((m) => m.anioMes))].sort();
  const mes = anioMes ?? mesesDatos[mesesDatos.length - 1] ?? hoy().slice(0, 7);
  const mNum = Number(mes.split("-")[1]);

  const bs = mockBloques();
  const pls = mockPlantillas();
  const etoMes = mockEtoHistorico().find((e) => e.mesNum === mNum)?.promedio ?? null;
  const [y, m] = mes.split("-").map(Number);
  const diasMes = new Date(y, m, 0).getDate();
  const demandaMes = etoMes != null ? Math.round((etoMes / diasMes) * diasMes) : null; // = etoMes

  const delMes = new Map(mensual.filter((r) => r.anioMes === mes).map((r) => [r.bloqueId, r]));
  const plById = (id: string) => pls.find((p) => p.id === (id.endsWith("O") ? "ORIENTE" : "PONIENTE"))!;

  const reposicionPorBloque = bs.map((b) => {
    const reg = delMes.get(b.id);
    const pm = plById(b.id).meses.find((x) => x.mesNum === mNum);
    const mmMeta = Math.round((etoMes ?? pm?.etoHistorico ?? 0) * (pm?.pctReposicion ?? 0) * 10) / 10;
    const mmAplicados = reg?.mmAplicados ?? 0;
    return {
      bloqueId: b.id,
      horas: reg?.horas ?? 0,
      mmAplicados,
      mmMeta,
      reposicionPct: mmMeta > 0 ? Math.round((mmAplicados / mmMeta) * 100) : 0,
    };
  });
  const conRiego = reposicionPorBloque.filter((r) => r.horas > 0);

  const acum = new Map<string, { horas: number; mm: number }>();
  for (const r of mensual) {
    const a = acum.get(r.bloqueId) ?? { horas: 0, mm: 0 };
    a.horas += r.horas;
    a.mm += r.mmAplicados;
    acum.set(r.bloqueId, a);
  }
  const m3Real = new Map<string, number>();
  for (const b of EXCEL.bloques) {
    const tot = Object.values(b.m3_caudalimetro).reduce<number>((a, v) => a + (v ?? 0), 0);
    if (tot > 0) m3Real.set(b.codigo, Math.round(tot));
  }
  const temporadaPorBloque = bs.map((b) => {
    const a = acum.get(b.id) ?? { horas: 0, mm: 0 };
    return {
      bloqueId: b.id,
      horas: Math.round(a.horas * 10) / 10,
      mmAplicados: Math.round(a.mm * 10) / 10,
      m3Reales: m3Real.get(b.id) ?? null,
    };
  });

  const ultimas = Object.values(EXCEL.riego_largo)
    .map((l) => l.ultimo)
    .filter((x): x is string => !!x)
    .sort();
  const ultima = ultimas[ultimas.length - 1] ?? null;
  const ultimoRiegoLargo = ultima
    ? { fecha: ultima, diasAtras: Math.max(0, diasEntre(ultima, hoy())) }
    : null;

  return {
    campoId: CAMPO_ID,
    anioMes: mes,
    reposicionMes: conRiego.length
      ? Math.round(conRiego.reduce((a, r) => a + r.reposicionPct, 0) / conRiego.length)
      : null,
    bloquesConRiego: conRiego.length,
    bloquesTotal: bs.length,
    demandaMes,
    m3Mes: Math.round([...delMes.values()].reduce((a, r) => a + (r.m3Teoricos ?? 0), 0)) || null,
    ultimoRiegoLargo,
    reposicionPorBloque,
    temporadaPorBloque,
  };
}

export { calcularSemana };

// ============================================================ planificación
// Ver PLANIFICACION_DISEÑO.md. Mismo comportamiento que
// backend/src/planificacion/planificacion.service.ts, pero contra localStorage.

const ETO_ANIO_DESDE = 2023;
const CONFIG_DEFECTO = { modo: "historico" as const, frecuenciaDias: 2 };
const MESES_AB = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const sieteNulos = <T = number | null>(): T[] => new Array(7).fill(null) as T[];

function fijar7(v: unknown, fallback: (number | null)[]): (number | null)[] {
  return Array.isArray(v) && v.length === 7 ? (v as (number | null)[]) : fallback;
}
function completar<T>(
  ids: string[],
  guardado: Record<string, T[]> | undefined,
  base: Record<string, T[]>,
): Record<string, T[]> {
  const out: Record<string, T[]> = {};
  for (const id of ids) {
    const g = guardado?.[id];
    out[id] = Array.isArray(g) && g.length === 7 ? g : base[id] ?? (sieteNulos() as T[]);
  }
  return out;
}

// -------------------------------------------------------- ETo histórico editable
export function mockEtoHistoricoEditable(campoId = CAMPO_ID): EtoHistorico {
  const ov = leerEto(campoId);
  const base = mockEtoHistorico();
  const aniosSet = new Set<number>();

  const meses0 = base.map((m) => {
    const porAnio: Record<string, number | null> = { ...m.porAnio };
    Object.keys(porAnio).forEach((k) => aniosSet.add(Number(k)));
    for (const [key, val] of Object.entries(ov.valores)) {
      const [yy, mm] = key.split("-").map(Number);
      if (mm === m.mesNum) {
        porAnio[String(yy)] = val;
        aniosSet.add(yy);
      }
    }
    return { mes: m.mes, mesNum: m.mesNum, porAnio };
  });

  const anios = [...aniosSet].filter((a) => Number.isFinite(a)).sort((a, b) => a - b);
  const tope = new Date().getUTCFullYear() - 1;
  const aniosPromedio =
    ov.aniosPromedio && ov.aniosPromedio.length
      ? [...ov.aniosPromedio].sort((a, b) => a - b)
      : anios.filter((a) => a >= ETO_ANIO_DESDE && a <= tope);

  const meses: EtoHistoricoMes[] = meses0.map((m) => {
    const vals = aniosPromedio
      .map((a) => m.porAnio[String(a)])
      .filter((v): v is number => v != null);
    const promedio = vals.length
      ? Math.round((vals.reduce((s, v) => s + v, 0) / vals.length) * 100) / 100
      : null;
    return { ...m, promedio };
  });

  return { anios, aniosPromedio, meses };
}

export function mockGuardarEtoHistorico(campoId = CAMPO_ID, input: EtoHistoricoInput): EtoHistorico {
  const ov = leerEto(campoId);
  if (input.valores) {
    for (const v of input.valores) {
      ov.valores[`${v.anio}-${String(v.mes).padStart(2, "0")}`] = v.eto;
    }
  }
  if (input.aniosPromedio) ov.aniosPromedio = [...input.aniosPromedio].sort((a, b) => a - b);
  guardarEto(campoId, ov);
  return mockEtoHistoricoEditable(campoId);
}

function etoDiaRef(eto: EtoHistorico, iso: string): number | null {
  const [y, m] = iso.split("-").map(Number);
  const prom = eto.meses.find((e) => e.mesNum === m)?.promedio ?? null;
  if (prom == null) return null;
  const dias = new Date(y, m, 0).getDate();
  return Math.round((prom / dias) * 100) / 100;
}

// --------------------------------------------------------------- helpers plan
function pctReposicionPorZona(): Record<string, Record<number, number>> {
  const out: Record<string, Record<number, number>> = { ORIENTE: {}, PONIENTE: {} };
  for (const zona of ["ORIENTE", "PONIENTE"] as const) {
    for (const m of EXCEL.plantillas[zona].meses) {
      const mn = MES_NUM[m.mes] ?? MES_NUM[m.mes?.trim?.() ?? ""] ?? 0;
      if (mn) out[zona][mn] = m.pct_reposicion ?? 1;
    }
  }
  return out;
}

function ultimoRiegoPrevio(lunes: string): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const b of EXCEL.bloques) {
    const serie = EXCEL.registro_diario[b.codigo] ?? {};
    let u: string | null = null;
    for (const [f, h] of Object.entries(serie)) {
      if (f < lunes && (h ?? 0) > 0 && (u === null || f > u)) u = f;
    }
    out[b.codigo] = u;
  }
  return out;
}

function riegoLargoAutoMap(campoId = CAMPO_ID): Record<string, RiegoLargoAuto> {
  const out: Record<string, RiegoLargoAuto> = {};
  for (const r of mockRiegoLargo(campoId)) {
    out[r.bloqueId] = { proximo: r.proximo, horas: r.horas };
  }
  return out;
}

function riegoLargoDiaSemana(campoId: string, dias: string[]): Record<string, number | null> {
  const [lunes, domingo] = [dias[0], dias[6]];
  const out: Record<string, number | null> = {};
  for (const r of mockRiegoLargo(campoId)) {
    out[r.bloqueId] = r.proximo && r.proximo >= lunes && r.proximo <= domingo ? diasEntre(lunes, r.proximo) : null;
  }
  return out;
}

/** Igual que el servidor: si otra pestaña guardó después de lo que se leyó, 409. */
export function exigirVersionMock(actual: string | undefined, siVersion: string | undefined): void {
  if (actual && siVersion && actual !== siVersion) throw new ApiError(409, "Cambió desde que se cargó.");
}

// ------------------------------------------------------------------ plan semana
export function mockPlanSemana(campoId = CAMPO_ID, lunesIso: string): PlanSemana {
  const prefill = mockSemanaDatos(lunesIso);
  const { lunes, dias } = prefill;
  const ids = mockBloques(campoId).map((b) => b.id);
  const guardado = leerPlan(campoId, lunes);
  const marcaLargo = riegoLargoDiaSemana(campoId, dias);

  if (guardado) {
    return {
      lunes,
      dias,
      et0: fijar7(guardado.et0, prefill.et0),
      et0Real: fijar7(guardado.et0Real, prefill.et0Real),
      lluvia: fijar7(guardado.lluvia, prefill.lluvia),
      horas: completar(ids, guardado.horas, prefill.horas),
      origen: completar(ids, guardado.origen, {}),
      riegoLargoDia: { ...marcaLargo, ...(guardado.riegoLargoDia ?? {}) },
      config: guardado.config ?? CONFIG_DEFECTO,
      anotaciones: guardado.anotaciones ?? {},
      horasDisponiblesPorSector: completar(SECTORES, guardado.horasDisponiblesPorSector, {}),
      guardado: true,
      actualizadoEn: guardado.actualizadoEn,
    };
  }

  return {
    lunes,
    dias,
    et0: prefill.et0,
    et0Real: prefill.et0Real,
    lluvia: prefill.lluvia,
    horas: prefill.horas,
    origen: Object.fromEntries(ids.map((id) => [id, sieteNulos()])),
    riegoLargoDia: marcaLargo,
    config: CONFIG_DEFECTO,
    anotaciones: {},
    horasDisponiblesPorSector: Object.fromEntries(SECTORES.map((s) => [s, sieteNulos()])),
    guardado: false,
  };
}

export function mockGuardarPlan(campoId = CAMPO_ID, input: PlanSemanaInput): PlanSemana {
  const { lunes } = semanaDe(input.lunes);
  exigirVersionMock(leerPlan(campoId, lunes)?.actualizadoEn, input.siVersion);
  const plan: PlanGuardado = {
    actualizadoEn: new Date().toISOString(),
    et0: input.et0,
    et0Real: input.et0Real,
    lluvia: input.lluvia,
    horas: input.horas,
    origen: input.origen,
    riegoLargoDia: input.riegoLargoDia,
    config: input.config ?? CONFIG_DEFECTO,
    anotaciones: input.anotaciones ?? {},
    horasDisponiblesPorSector: input.horasDisponiblesPorSector ?? {},
  };
  guardarPlan(campoId, lunes, plan);
  return mockPlanSemana(campoId, lunes);
}

// --------------------------------------------- comparación plan vs. real
/**
 * Plan vs. real, sin `desde`/`hasta` la semana en curso. Lo planificado sale
 * de `mockPlanSemana` (semana a semana); lo regado, del histórico Excel —
 * en mock no hay overlay de registro manual todavía (eso lo cubre
 * `RiegoStore` en el backend real). Ver `comparacionRiego.ts`.
 */
export function mockComparacionRiego(campoId = CAMPO_ID, desde?: string, hasta?: string): ComparacionRiego {
  const desdeIso = desde ?? semanaDe(hoy()).lunes;
  const hastaIso = hasta ?? sumarDias(semanaDe(hoy()).lunes, 6);
  const { base, info, simulado } = mockComparacionBase(campoId, desdeIso, hastaIso);
  return { ...base, indicadores: indicadores(base, info), simulado };
}

export function mockTendenciaRiego(campoId = CAMPO_ID, semanas = 8, hastaLunes?: string): SemanaCumplimiento[] {
  const ultimo = semanaDe(hastaLunes ?? hoy()).lunes;
  const primero = sumarDias(ultimo, -7 * (semanas - 1));
  const { base } = mockComparacionBase(campoId, primero, sumarDias(ultimo, 6));
  const lista = Array.from({ length: semanas }, (_, i) => {
    const s = semanaDe(sumarDias(primero, 7 * i));
    return { lunes: s.lunes, domingo: s.dias[6], numero: s.numero };
  });
  return tendenciaSemanal(base, lista);
}

/** Igual que `ResumenEjecutivoService.construir` del backend, con las mismas secciones. */
export function mockResumenEjecutivo(campoId = CAMPO_ID, lunesPedido?: string): ResumenEjecutivo {
  const h = hoy();
  const ayer = sumarDias(h, -1);
  const s = semanaDe(lunesPedido ?? ayer);
  const domingo = s.dias[6];
  const evaluadoHasta = domingo < ayer ? domingo : ayer < s.lunes ? sumarDias(s.lunes, -1) : ayer;
  const semana = mockComparacionBase(campoId, s.lunes, domingo);
  const tendencia = mockTendenciaRiego(campoId, 8, s.lunes);
  const riego = construirSeccionRiego({
    indicadores: indicadores(recortar(semana.base, s.lunes, evaluadoHasta), semana.info),
    tendencia,
    riegoLargoAtrasados: mockRiegoLargo(campoId)
      .filter((l) => l.diasParaProximo != null && l.diasParaProximo < 0)
      .map((l) => ({ bloqueId: l.bloqueId, diasAtraso: -(l.diasParaProximo as number) }))
      .sort((a, b) => b.diasAtraso - a.diasAtraso),
    margenPct: Math.round(MARGEN_CUMPLIMIENTO * 100),
    simulado: semana.simulado || tendencia.some((t) => t.simulado),
    bloquesTotal: semana.info.length,
  });
  const sd = mockSemanaDatos(s.lunes);
  const clima = construirSeccionClima({ dias: sd.dias, etoTeorica: sd.et0, etoReal: sd.et0Real, lluvia: sd.lluvia });
  const campo = mockCampos().find((c) => c.id === campoId) ?? mockCampos()[0];
  return {
    campo: { id: campo.id, nombre: campo.nombre },
    generadoEn: new Date().toISOString(),
    periodo: { lunes: s.lunes, desde: s.lunes, hasta: domingo, numero: s.numero, evaluadoHasta },
    simulado: !!riego.simulado,
    secciones: [riego, clima],
  };
}

/** Plan guardado + registro real + riego simulado en los días sin datos (misma regla que el backend). */
function mockComparacionBase(campoId: string, desdeIso: string, hastaIso: string) {
  const fechas = Array.from({ length: diasEntre(desdeIso, hastaIso) + 1 }, (_, i) => sumarDias(desdeIso, i));
  const info: InfoBloque[] = mockBloques(campoId).map((b) => ({
    codigo: b.id,
    sector: b.sector,
    ppSistemaMmh: b.ppSistemaMmh,
    caudalLs: b.caudalLs,
  }));
  const bloques = info.map((b) => b.codigo);

  const planificado: Record<string, (number | null)[]> = {};
  for (const b of bloques) planificado[b] = fechas.map(() => null);
  const lunesDelRango = new Set(fechas.map((f) => semanaDe(f).lunes));
  for (const lunes of lunesDelRango) {
    const plan = mockPlanSemana(campoId, lunes);
    plan.dias.forEach((fecha, i) => {
      const idx = fechas.indexOf(fecha);
      if (idx < 0) return;
      for (const b of bloques) planificado[b][idx] = plan.horas[b]?.[i] ?? null;
    });
  }

  const regado: Record<string, (RegadoDia | null)[]> = {};
  for (const b of bloques) regado[b] = fechas.map(() => null);
  const registro = mockRegistroDiario(desdeIso, hastaIso);
  for (const r of registro) {
    const idx = fechas.indexOf(r.fecha);
    if (idx < 0 || !(r.bloqueId in regado) || r.horasRiego <= 0) continue;
    regado[r.bloqueId][idx] = { horas: r.horasRiego, fuente: "manual" };
  }

  // Banco de pruebas: un informe del ICC cargado trae riego en días sin plan, para ver la fila
  // «sin planificar» sin necesitar datos reales. Y, como en el backend, con riego real no hay simulado.
  const conIcc = cargasIccMock.length > 0;
  if (conIcc) {
    const lunes = semanaDe(hoy()).lunes;
    const sinPlan: [string, number, number][] = [["6252P", 0, 8], ["6505O", 0, 8], ["6505O", 2, 3.5], ["7001O", 1, 7.6]];
    for (const [b, dia, horas] of sinPlan) {
      const j = fechas.indexOf(sumarDias(lunes, dia));
      if (j >= 0 && b in regado && !(planificado[b][j] && planificado[b][j]! > 0)) regado[b][j] = { horas, fuente: "icc_pro" };
    }
  }

  // Simulado: días ya cerrados (máx. 180 atrás) sin ningún registro real en el campo.
  const h = hoy();
  const ventanaDesde = sumarDias(h, -180);
  const conDatos = new Set(registro.map((r) => r.fecha));
  let simulado = false;
  for (const b of bloques) {
    fechas.forEach((fecha, j) => {
      const plan = planificado[b][j];
      if (conIcc || !plan || plan <= 0 || conDatos.has(fecha) || fecha < ventanaDesde || fecha >= h) return;
      simulado = true;
      const horas = simularHoras(b, fecha, plan);
      regado[b][j] = horas > 0 ? { horas, fuente: "simulado" } : null;
    });
  }

  const base = compararRiego({ fechas, bloques, planificado, regado, margen: MARGEN_CUMPLIMIENTO, hoy: h });
  return { base, info, simulado };
}

export function mockEnviarResumen(): EnviarResumenResultado {
  return { enviados: 0, smtpConfigurado: false };
}

export const mockRiegosSemana = (campoId: string) => ({ riegosSemana: ultimosRiegosSemana(campoId) });

export function mockAutoPlan(campoId = CAMPO_ID, req: AutoPlanRequest): AutoPlanResultado {
  const { lunes, dias } = semanaDe(req.lunes);
  const bloques = mockBloques(campoId);

  let horasActuales = req.horasActuales;
  let origenActual = req.origenActual ?? {};
  if (!horasActuales) {
    const guardado = leerPlan(campoId, lunes);
    if (guardado) {
      horasActuales = guardado.horas;
      origenActual = guardado.origen;
    } else {
      horasActuales = mockSemanaDatos(lunes).horas;
    }
  }

  const eto = mockEtoHistoricoEditable(campoId);

  // Ancla: último riego real + último planificado la semana anterior.
  const ultimoRiego = ultimoRiegoPrevio(lunes);
  const horasPrevias = req.horasPrevias ?? leerPlan(campoId, sumarDias(lunes, -7))?.horas;
  if (horasPrevias) {
    const prevDias = Array.from({ length: 7 }, (_, i) => sumarDias(lunes, -7 + i));
    for (const b of bloques) {
      const h = horasPrevias[b.id];
      if (!h) continue;
      for (let d = 6; d >= 0; d--) {
        if (h[d] != null) {
          const f = prevDias[d];
          if (!ultimoRiego[b.id] || f > ultimoRiego[b.id]!) ultimoRiego[b.id] = f;
          break;
        }
      }
    }
  }

  return generarPlanAuto({
    dias,
    modo: req.modo,
    frecuenciaDias: req.frecuenciaDias ?? 2,
    riegosSemana: req.riegosSemana,
    // Sin plantilla (sector Clonal) el automático no los toca.
    bloques: bloques.flatMap((b) => {
      const zona = zonaDe(b);
      return zona ? [{ id: b.id, zona, sector: b.sector, caudalLs: b.caudalLs, mmPorRiego: b.mmPorRiego, horasNormales: b.horasNormales ?? 2 }] : [];
    }),
    pctReposicion: pctReposicionPorZona(),
    etoDia: (iso) => etoDiaRef(eto, iso),
    ultimoRiego,
    riegoLargo: riegoLargoAutoMap(campoId),
    horasActuales: horasActuales ?? {},
    origenActual,
    desde: req.desde,
    hasta: req.hasta,
    bloquesFiltro: req.bloques,
  });
}

// -------------------------------------------------------------- ayuda contextual
export function mockAyudaContextual(campoId = CAMPO_ID, mes?: number): AyudaContextual[] {
  const ov = leerAyuda(campoId);
  const out: AyudaContextual[] = [];
  for (const zona of ["ORIENTE", "PONIENTE"] as const) {
    for (const m of EXCEL.plantillas[zona].meses) {
      const mn = MES_NUM[m.mes] ?? 0;
      if (!mn || (mes && mn !== mes)) continue;
      out.push({ zona, mes: mn, texto: ov.textos[`${zona}-${mn}`] ?? m.observaciones ?? "" });
    }
  }
  return out;
}

export function mockGuardarAyudaContextual(
  campoId = CAMPO_ID,
  items: AyudaContextual[],
): AyudaContextual[] {
  const ov = leerAyuda(campoId);
  for (const it of items) ov.textos[`${it.zona}-${it.mes}`] = it.texto;
  guardarAyuda(campoId, ov);
  return mockAyudaContextual(campoId);
}

// --------------------------------------------------------------- caudalímetro
export function mockCaudalimetro(_campoId = CAMPO_ID, anio = 2026): CaudalimetroMes[] {
  const haById = new Map(EXCEL.bloques.map((b) => [b.codigo, b.superficie_ha]));
  const out: CaudalimetroMes[] = [];
  for (const b of EXCEL.bloques) {
    MESES_AB.forEach((ab, i) => {
      const m3 = b.m3_caudalimetro[ab] ?? null;
      if (m3 == null) return;
      const ha = haById.get(b.codigo) ?? null;
      const mm = ha ? Math.round((m3 / (ha * 10)) * 10) / 10 : null;
      out.push({ bloqueId: b.codigo, anio, mes: i + 1, m3, mm });
    });
  }
  return out;
}

// ------------------------------------------------------------ programa diario
// 24 turnos de una hora; la hora de cada turno es editable y se guarda con el
// día (igual que en el backend, ver `programa-diario.logic.ts`).
const DIAS_ATRAS = 364;

/** Igual que `ProgramaDiarioService.encadenado`. */
export function mockEncadenado(campoId: string, desde: string, hasta: string): DiaEncadenado[] {
  const bloques = mockBloques(campoId);
  const semanas = new Map<string, PlanSemana>();
  const leerDia = (f: string): DiaPorEncadenar => {
    const { lunes, dias: deLaSemana } = semanaDe(f);
    if (!semanas.has(lunes)) semanas.set(lunes, mockPlanSemana(campoId, lunes));
    const i = deLaSemana.indexOf(f);
    const bloquesPorSector: Record<string, string[]> = {};
    const horasPorBloque: Record<string, number> = {};
    for (const b of bloques) {
      const h = semanas.get(lunes)!.horas[b.id]?.[i] ?? 0;
      if (h <= 0) continue;
      (bloquesPorSector[b.sector] ??= []).push(b.codigo);
      horasPorBloque[b.codigo] = h;
    }
    const g = leerProgramaDiario(campoId, f);
    const guardado = g && { inicio: g.inicio ?? null, horasConRiego: g.turnos.filter((t) => t.bloques.length > 0).map((t) => t.horaInicio) };
    return { fecha: f, guardado: guardado ?? undefined, bloquesPorSector, horasPorBloque };
  };
  const dias: DiaPorEncadenar[] = [];
  for (let f = desde; f <= hasta; f = sumarDias(f, 1)) dias.push(leerDia(f));
  for (let n = 1; n <= DIAS_ATRAS && corteDeCadena(dias, desde) < 0; n++) dias.unshift(leerDia(sumarDias(desde, -n)));
  return encadenarDias(dias, new Map(bloques.map((b) => [b.codigo, b.caudalLs]))).filter((d) => d.fecha >= desde);
}

export function mockProgramaDiario(campoId = CAMPO_ID, fecha: string): ProgramaDiario {
  const guardado = leerProgramaDiario(campoId, fecha);
  const guardados = guardado?.turnos ?? [];
  const bloquesPorOrden = new Map(guardados.map((t) => [t.orden, t.bloques]));
  const [{ partida }] = mockEncadenado(campoId, fecha, fecha);
  const inicio = guardado ? (guardado.inicio ?? null) : partida;
  return {
    fecha,
    inicio,
    partida,
    turnos: horasDelDia(guardados, inicio).map((horaInicio, orden) => ({
      orden,
      horaInicio,
      bloques: bloquesPorOrden.get(orden) ?? [],
    })),
    guardado: guardado != null,
    nota: guardado?.nota ?? NOTA_PROGRAMA_DIARIO_DEFECTO,
    actualizadoEn: guardado?.actualizadoEn,
  };
}

export function mockGuardarProgramaDias(campoId = CAMPO_ID, dias: ProgramaDiarioInput[]): ProgramaDiario[] {
  for (const d of dias) exigirVersionMock(leerProgramaDiario(campoId, d.fecha)?.actualizadoEn, d.siVersion);
  return dias.map((d) => mockGuardarProgramaDiario(campoId, { ...d, siVersion: undefined }));
}

export function mockGuardarProgramaDiario(campoId = CAMPO_ID, input: ProgramaDiarioInput): ProgramaDiario {
  const previo = leerProgramaDiario(campoId, input.fecha);
  exigirVersionMock(previo?.actualizadoEn, input.siVersion);
  const inicio = input.inicio !== undefined ? input.inicio : previo ? (previo.inicio ?? null) : INICIO_DIA;
  const mismas = previo && (previo.inicio ?? null) === inicio ? previo.turnos : [];
  const armados = armarTurnos(horasDelDia(mismas, inicio), input.turnos, inicio);
  guardarProgramaDiario(campoId, input.fecha, inicio, turnosAGuardar(armados, inicio), input.nota ?? previo?.nota ?? null);
  return mockProgramaDiario(campoId, input.fecha);
}

export function mockProgramaDiarioAuto(
  campoId = CAMPO_ID,
  req: ProgramaDiarioAutoRequest,
): ProgramaDiarioAutoResultado {
  const caudalPorBloque = new Map(mockBloques(campoId).map((b) => [b.codigo, b.caudalLs]));
  return generarProgramaDiario(req.bloquesPorSector, caudalPorBloque, req.horas ?? horasDesde(INICIO_DIA), req.horasPorBloque);
}

// ─────────────────────────────────────────────────────────────────────────────
// Informe del ICC — solo para el banco de pruebas: el mock no lee el .xls,
// arma un resultado verosímil y un detalle a partir del riego ya simulado.
// ─────────────────────────────────────────────────────────────────────────────
let cargasIccMock: CargaIcc[] = [];

export function mockCargasIcc(): CargaIcc[] {
  return cargasIccMock;
}

export function mockCargarInformeIcc(nombre: string): ResultadoCargaIcc {
  if (!/\.xlsx?$/i.test(nombre)) {
    throw new Error("El archivo no es un Excel (.xls) del ICC. Hay que subir el informe tal como lo exporta el ICC.");
  }
  const repetida = cargasIccMock.find((c) => c.nombreArchivo === nombre);
  const lunes = semanaDe(hoy()).lunes;
  const carga: CargaIcc = repetida ?? {
    id: `mock-${Date.now()}`,
    nombreArchivo: nombre,
    cargadoEn: new Date().toISOString(),
    cargadoPor: "Usuario de prueba",
    filas: 197,
    eventosNuevos: cargasIccMock.length ? 0 : 197,
    eventosRepetidos: cargasIccMock.length ? 197 : 0,
    desde: `${sumarDias(lunes, -1)}T22:21:18`,
    hasta: `${lunes}T16:27:27`,
    topeAlcanzado: false,
  };
  if (!repetida) cargasIccMock = [carga, ...cargasIccMock];
  return { ...carga, yaCargado: !!repetida, diasConRiego: 1, bloquesConRiego: 14, horasRegadas: 85.3, noClasificados: 0, fallas: 1, riegosSinCierre: 0 };
}

export function mockDeshacerCargaIcc(cargaId: string): CargaIcc[] {
  cargasIccMock = cargasIccMock.filter((c) => c.id !== cargaId);
  return cargasIccMock;
}

/** Sin informe simulado no hay nada; con uno, dos activaciones de ejemplo dentro del rango (una abierta). */
export function mockHeladasIcc(desde: string, hasta: string): ControlHeladas {
  if (!cargasIccMock.length) return { desde, hasta, activaciones: [] };
  const dia = (n: number) => sumarDias(desde, Math.min(n, diasEntre(desde, hasta)));
  return {
    desde,
    hasta,
    activaciones: [
      { programa: "HELADA (S25)", jornada: dia(2), inicio: `${dia(2)}T05:42:10`, fin: `${dia(2)}T06:21:30`, horas: 0.66, cierre: "cerrado", caudalM3h: 0, flujoEsperadoM3h: 0 },
      { programa: "EMERGENCIA HELADA", jornada: dia(3), inicio: `${dia(3)}T04:15:02`, fin: null, horas: null, cierre: "sin_cierre", caudalM3h: null, flujoEsperadoM3h: null },
    ],
  };
}

export function mockRiegoIccDias(campoId: string, desde: string, hasta: string): RiegoIccDia[] {
  if (!cargasIccMock.length) return [];
  const { base, info } = mockComparacionBase(campoId, desde, hasta);
  const caudalDe = new Map(info.map((b) => [b.codigo, b.caudalLs]));
  const r2 = (n: number) => Math.round(n * 100) / 100;
  const filas: RiegoIccDia[] = [];
  for (const b of base.bloques) {
    for (const d of b.dias) {
      if (d.regado <= 0) continue;
      // Variación fija por bloque y día, para que la pantalla no cambie al recargar.
      const semilla = [...`${b.bloqueId}${d.fecha}`].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 997, 7) / 997;
      const ls = caudalDe.get(b.bloqueId) ?? 0;
      const caudalBloque = ls > 0 ? r2(ls * 3.6) : null;
      const esperado = semilla > 0.3 && caudalBloque ? r2(caudalBloque * 1.05) : 0;
      const caudal = caudalBloque ? r2(caudalBloque * (0.72 + semilla * 0.4)) : null;
      const cortado = semilla < 0.2;
      filas.push({
        bloqueId: b.bloqueId,
        fecha: d.fecha,
        nCiclos: cortado ? 2 : 1,
        horasRegadas: d.regado,
        horasReloj: d.regado,
        horasContador: Math.min(d.regado, 2),
        horasProgramadasIcc: 2,
        pendienteMin: cortado ? Math.round(semilla * 200) : 0,
        cortes: cortado ? 1 : 0,
        sinCierre: false,
        caudalM3h: caudal,
        flujoEsperadoM3h: esperado,
        desvCaudalPct: caudal && esperado ? Math.round(((caudal - esperado) * 1000) / esperado) / 10 : null,
        caudalBloqueM3h: caudalBloque,
        desvCaudalBloquePct: caudal && caudalBloque ? Math.round(((caudal - caudalBloque) * 1000) / caudalBloque) / 10 : null,
        inicio: `${d.fecha}T08:30:00`,
        fin: `${d.fecha}T10:30:00`,
        observaciones: cortado ? "riego cortado" : null,
      });
    }
  }
  return filas.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.bloqueId.localeCompare(b.bloqueId));
}

// ─────────────────────────────────────────────────────────────────────────────
// Fertilización — solo banco de pruebas. La base es lo importado del libro
// «Programa fertilización 2026-2027» (`data/fertilizacion.json`: programa, BD
// y las aplicaciones con real); encima va lo que se edita acá, que queda en el
// navegador. El JSON se baja recién al abrir la sección.
// ─────────────────────────────────────────────────────────────────────────────
interface FertLibro {
  temporada: string;
  meses: string[];
  programa: Fertilizacion["programa"];
  libro: Fertilizacion["libro"];
  cuentasHoja: Fertilizacion["cuentasHoja"];
  icc: Fertilizacion["icc"];
  aplicaciones: { id: string; b: string; p: string; m: string; f: string | null; r: number; q: string | null; icc: boolean | null; texto?: string; fechaTexto?: string }[];
}

let fertLibro: Promise<FertLibro> | null = null;
const cargarFertLibro = () => (fertLibro ??= import("@/data/fertilizacion.json").then((m) => m.default as unknown as FertLibro));

/** Id estable de un aplicador que venía escrito en el libro. */
const idAplicadorLibro = (nombre: string) => `libro-${nombre.toLowerCase()}`;

export async function mockFertilizacion(campoId = CAMPO_ID): Promise<Fertilizacion> {
  const base = await cargarFertLibro();
  const propio = leerFert(campoId);
  const programa = structuredClone(base.programa);
  for (const [sector, meses] of Object.entries(propio.programa) as [FertSector, Record<string, Record<string, number | null>>][]) {
    for (const [mes, dosis] of Object.entries(meses)) {
      for (const [productoId, valor] of Object.entries(dosis)) {
        const delMes = (programa[sector][mes] ??= {});
        if (valor == null || valor <= 0) delete delMes[productoId];
        else delMes[productoId] = valor;
      }
    }
  }
  const nombresLibro = [...new Set(base.aplicaciones.map((a) => a.q).filter((q): q is string => !!q))];
  const libro: Fertilizacion["libro"] = {};
  for (const [id, l] of Object.entries(base.libro)) {
    libro[id] = { ...l, cuenta: propio.cuentas && id in propio.cuentas ? propio.cuentas[id] : l.cuenta };
  }
  return {
    temporada: base.temporada,
    meses: base.meses,
    productos: propio.productos ?? PRODUCTOS_FERT,
    aplicadores: propio.aplicadores ?? nombresLibro.map((nombre) => ({ id: idAplicadorLibro(nombre), nombre, activo: true })),
    programa,
    libro,
    cuentasHoja: base.cuentasHoja,
    icc: base.icc,
    aplicaciones: [
      ...base.aplicaciones.map((a): FertAplicacion => ({
        id: a.id,
        bloqueId: a.b,
        productoId: a.p,
        mes: a.m,
        fecha: a.f,
        dosis: null,
        real: a.r,
        aplicadorId: a.q ? idAplicadorLibro(a.q) : null,
        origen: "libro",
        riegoIcc: a.icc,
        ...(a.texto || a.fechaTexto ? { textoLibro: a.texto ?? a.fechaTexto } : {}),
      })),
      ...propio.aplicaciones,
    ],
  };
}

/**
 * Pone productos en el riego de sus bloques (o cambia su dosis, su real o quién aplicó).
 * Una por bloque, producto y día. Todo en una sola escritura.
 */
export async function mockGuardarAplicacionesFert(campoId = CAMPO_ID, inputs: FertAplicacionInput[]): Promise<Fertilizacion> {
  const propio = leerFert(campoId);
  const porId = new Map(propio.aplicaciones.map((a) => [a.id, a]));
  for (const input of inputs) {
    const id = `app-${input.fecha}-${input.bloqueId}-${input.productoId}`;
    porId.set(id, {
      id,
      bloqueId: input.bloqueId,
      productoId: input.productoId,
      mes: input.fecha.slice(0, 7),
      fecha: input.fecha,
      dosis: input.dosis,
      real: input.real,
      aplicadorId: input.real == null ? null : input.aplicadorId,
      origen: "app",
      riegoIcc: null,
    });
  }
  guardarFert(campoId, { ...propio, aplicaciones: [...porId.values()] });
  return mockFertilizacion(campoId);
}

export async function mockQuitarAplicacionFert(campoId = CAMPO_ID, id: string): Promise<Fertilizacion> {
  const propio = leerFert(campoId);
  guardarFert(campoId, { ...propio, aplicaciones: propio.aplicaciones.filter((a) => a.id !== id) });
  return mockFertilizacion(campoId);
}

export async function mockGuardarProgramaFert(campoId = CAMPO_ID, input: FertProgramaInput): Promise<Fertilizacion> {
  const propio = leerFert(campoId);
  const delSector = (propio.programa[input.sector] ??= {});
  delSector[input.mes] = { ...delSector[input.mes], [input.productoId]: input.dosis };
  guardarFert(campoId, propio);
  return mockFertilizacion(campoId);
}

export async function mockGuardarAjustesFert(campoId = CAMPO_ID, input: FertAjustesInput): Promise<Fertilizacion> {
  const propio = leerFert(campoId);
  if ("aplicadores" in input) propio.aplicadores = input.aplicadores;
  else if ("productos" in input) propio.productos = input.productos;
  else propio.cuentas = { ...propio.cuentas, ...input.cuentas };
  guardarFert(campoId, propio);
  return mockFertilizacion(campoId);
}

/** En el banco de pruebas el libro ya viene cargado (`data/fertilizacion.json`): importar solo informa lo que hay. */
export async function mockImportarLibroFert(campoId = CAMPO_ID): Promise<ResultadoImportacionFert> {
  const datos = await mockFertilizacion(campoId);
  const dosis = Object.values(datos.programa).reduce((a, meses) => a + Object.values(meses).reduce((b, p) => b + Object.keys(p).length, 0), 0);
  return {
    aplicaciones: datos.aplicaciones.filter((a) => a.origen === "libro").length,
    dosis,
    productos: 0,
    aplicadores: 0,
    sinBloque: [],
    datos,
  };
}
export { mockGuardarTurnos, mockRiegoTurnos, mockTurnos } from "./mockTurnos";
