/**
 * Foto del Excel (`seed-data.json`) -> DTOs del contrato. Solo la usa
 * `FuenteExcel` (tests sin base) y como referencia de paridad con
 * `FuentePostgres`. Mismo criterio que `frontend/src/api/mock.ts`.
 */
import type {
  AyudaContextual,
  Bloque,
  Campo,
  CaudalimetroMes,
  ClimaDia,
  EtoHistoricoMes,
  MesRegistro,
  Plantilla,
  RegistroDia,
  RegistroMes,
} from "../contracts";
import { CAMPO_ID, NUM_MES, type ExcelData, type ExcelPlantillaMes } from "./datos.service";
import { MESES_TEMPORADA, NOMBRE_MES, type UltimoLargo } from "./calculos";

const MESES_AB = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const MES_NUM: Record<string, number> = Object.fromEntries(NOMBRE_MES.map((n, i) => [n, i + 1]));
const mesNum = (s: string) => MES_NUM[s.trim()] ?? 0;

export function campos(x: ExcelData): Campo[] {
  return [{ id: CAMPO_ID, nombre: x.meta.fundo }];
}

export function bloques(x: ExcelData, campoId = CAMPO_ID): Bloque[] {
  return x.bloques.map((b) => ({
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

function toPlantilla(id: string, campoId: string, p: { nombre: string; meses: ExcelPlantillaMes[] }): Plantilla {
  return {
    id,
    campoId,
    nombre: p.nombre || id,
    meses: p.meses.map((m) => ({
      mes: m.mes.trim(),
      mesNum: mesNum(m.mes),
      estadoFenologico: m.estado_fenologico,
      pctReposicion: m.pct_reposicion ?? 0,
      mmRiego: m.mm_riego_ha ?? 5.34,
      riegosLargos: m.riegos_largos,
      etoHistorico: m.et_prom_2023_25,
    })),
  };
}

export function plantillas(x: ExcelData, campoId = CAMPO_ID): Plantilla[] {
  return (["ORIENTE", "CENTRO", "PONIENTE"] as const).map((k) => toPlantilla(k, campoId, x.plantillas[k]));
}

/** Tabla de ETo mensual por año, en orden de temporada (sin `promedio`: lo calcula `etoHistoricoEditable`). */
export function etoHistoricoBase(x: ExcelData): EtoHistoricoMes[] {
  const porMes = new Map(x.eto_historico_mensual.map((row) => [mesNum(String(row.mes)), row]));
  return MESES_TEMPORADA.map((mn) => {
    const row = porMes.get(mn);
    const porAnio: Record<string, number | null> = {};
    for (const [k, v] of Object.entries(row ?? {})) {
      if (k === "mes" || k === "promedio") continue;
      porAnio[k] = typeof v === "number" ? v : null;
    }
    return { mes: NOMBRE_MES[mn - 1], mesNum: mn, porAnio, promedio: null };
  });
}

export function ayudaBase(x: ExcelData): AyudaContextual[] {
  const out: AyudaContextual[] = [];
  for (const zona of ["ORIENTE", "PONIENTE"] as const) {
    for (const m of x.plantillas[zona].meses) {
      const mes = mesNum(m.mes);
      if (mes) out.push({ zona, mes, texto: m.observaciones ?? "" });
    }
  }
  return out;
}

export function climaDiario(x: ExcelData, desde?: string, hasta?: string): ClimaDia[] {
  const { et0, preci } = x.clima_diario;
  return Object.keys(et0)
    .sort()
    .filter((f) => (!desde || f >= desde) && (!hasta || f <= hasta))
    .map((f) => ({ fecha: f, eto: et0[f] ? et0[f]! : null, precipitacionMm: preci[f] ?? null }));
}

export function registroDiario(x: ExcelData, desde?: string, hasta?: string): RegistroDia[] {
  const out: RegistroDia[] = [];
  for (const [bloqueId, serie] of Object.entries(x.registro_diario)) {
    for (const [fecha, h] of Object.entries(serie)) {
      if (desde && fecha < desde) continue;
      if (hasta && fecha > hasta) continue;
      out.push({ fecha, bloqueId, horasRiego: h });
    }
  }
  return out.sort((a, b) => a.fecha.localeCompare(b.fecha) || a.bloqueId.localeCompare(b.bloqueId));
}

export function registroMensual(x: ExcelData, desde?: string, hasta?: string): RegistroMes[] {
  const bs = bloques(x);
  const porId = new Map(bs.map((b) => [b.id, b]));
  const excelById = new Map(x.bloques.map((b) => [b.codigo, b]));
  const out: RegistroMes[] = [];
  for (const [bloqueId, meses] of Object.entries(x.registro_mensual)) {
    for (const [anioMes, agg] of Object.entries(meses)) {
      if (desde && anioMes < desde.slice(0, 7)) continue;
      if (hasta && anioMes > hasta.slice(0, 7)) continue;
      const m = Number(anioMes.split("-")[1]);
      const b = porId.get(bloqueId);
      const pp = b?.ppSistemaMmh ?? 2.67;
      const ha = b?.superficieHa ?? null;
      const mmAplicados = Math.round(agg.horas * pp * 100) / 100;
      const m3Teoricos = ha != null ? Math.round(mmAplicados * ha * 100) / 10 : null;
      const m3Reales = excelById.get(bloqueId)?.m3_caudalimetro[(NUM_MES[m] ?? "").slice(0, 3).toLowerCase()] ?? null;
      out.push({ bloqueId, anioMes, horas: agg.horas, diasRegados: agg.dias, mmAplicados, m3Teoricos, m3Reales });
    }
  }
  return out.sort((a, b) => a.anioMes.localeCompare(b.anioMes) || a.bloqueId.localeCompare(b.bloqueId));
}

export function mesesConRegistro(x: ExcelData): MesRegistro[] {
  const porMes = new Map<string, { bloques: Set<string>; horas: number }>();
  for (const [b, serie] of Object.entries(x.registro_diario)) {
    for (const [f, h] of Object.entries(serie)) {
      const am = f.slice(0, 7);
      const e = porMes.get(am) ?? { bloques: new Set<string>(), horas: 0 };
      if (h > 0) e.bloques.add(b);
      e.horas += h;
      porMes.set(am, e);
    }
  }
  return [...porMes.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([anioMes, e]) => ({ anioMes, bloquesConRiego: e.bloques.size, horas: Math.round(e.horas * 100) / 100 }));
}

export function ultimosRiegosLargos(x: ExcelData): Record<string, UltimoLargo> {
  return Object.fromEntries(x.bloques.map((b) => [b.codigo, x.riego_largo[b.codigo] ?? { ultimo: null, horas: null }]));
}

/** bloque -> fecha ISO del último riego real anterior a `lunes` (o null). */
export function ultimoRiegoPrevio(x: ExcelData, lunes: string): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const b of x.bloques) {
    let u: string | null = null;
    for (const [fecha, h] of Object.entries(x.registro_diario[b.codigo] ?? {})) {
      if (fecha < lunes && (h ?? 0) > 0 && (u === null || fecha > u)) u = fecha;
    }
    out[b.codigo] = u;
  }
  return out;
}

/** Lecturas del caudalímetro por bloque/mes, con su equivalente en mm. */
export function caudalimetro(x: ExcelData, anio = 2026): CaudalimetroMes[] {
  const out: CaudalimetroMes[] = [];
  for (const b of x.bloques) {
    MESES_AB.forEach((ab, i) => {
      const m3 = b.m3_caudalimetro[ab] ?? null;
      if (m3 == null) return;
      const ha = b.superficie_ha;
      out.push({ bloqueId: b.codigo, anio, mes: i + 1, m3, mm: ha ? Math.round((m3 / (ha * 10)) * 10) / 10 : null });
    });
  }
  return out;
}
