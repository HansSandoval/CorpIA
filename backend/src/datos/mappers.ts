/**
 * ExcelData -> DTOs del contrato. Port de `frontend/src/api/mock.ts`.
 * Cuando los repositorios lean de Prisma, se reemplazan por queries; la salida
 * (los DTOs) no cambia.
 */
import type {
  AyudaContextual,
  Bloque,
  Campo,
  CaudalimetroMes,
  ClimaDia,
  EtoHistorico,
  EtoHistoricoMes,
  Plantilla,
  RegistroDia,
  RegistroMes,
  ResumenCampo,
  RiegoLargoBloque,
  SemanaDatos,
} from "../contracts";
import { CAMPO_ID, NUM_MES, type ExcelData, type ExcelPlantillaMes } from "./datos.service";

const CICLO_LARGO = 15;
/** Piso de la ventana de años del promedio de ETo. Ver PLANIFICACION_DISEÑO.md Q4. */
export const ETO_ANIO_DESDE = 2023;
const hoy = () => new Date().toISOString().slice(0, 10);
const MESES_AB = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

const MES_NUM: Record<string, number> = {
  Enero: 1, Febrero: 2, Marzo: 3, Abril: 4, Mayo: 5, Junio: 6,
  Julio: 7, Agosto: 8, Septiembre: 9, Octubre: 10, Noviembre: 11, Diciembre: 12,
};

const parse = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
};
const sumarDias = (iso: string, n: number) => new Date(parse(iso) + n * 864e5).toISOString().slice(0, 10);
const diasEntre = (a: string, b: string) => Math.round((parse(b) - parse(a)) / 864e5);
const lunesDe = (iso: string) => {
  const d = new Date(parse(iso));
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
};
const diasSemana = (lunesIso: string) =>
  Array.from({ length: 7 }, (_, i) => sumarDias(lunesIso, i));

export function campos(x: ExcelData): Campo[] {
  return [{ id: CAMPO_ID, nombre: x.meta.fundo, cuenta: "455" }];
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
      mes: m.mes,
      mesNum: MES_NUM[m.mes] ?? 0,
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

export function etoHistorico(x: ExcelData): EtoHistoricoMes[] {
  return x.eto_historico_mensual.map((row) => {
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

function etoRefDia(x: ExcelData, iso: string): number | null {
  const [y, m] = iso.split("-").map(Number);
  const prom = etoHistorico(x).find((e) => e.mesNum === m)?.promedio ?? null;
  if (prom == null) return null;
  return Math.round((prom / new Date(y, m, 0).getDate()) * 100) / 100;
}

/**
 * `et0` es el teórico (siempre el histórico — ver `etoRefDia`); `et0Real` es
 * lo medido de verdad ese día, hoy desde `clima_diario` del Excel, más
 * adelante desde WiseConn/DropControl (Fase 2, mismo shape). Sin dato =
 * `null` ("–" en pantalla). El cálculo de reposición usa `et0Real` cuando
 * hay, si no cae al teórico — ver `etoEfectivo()` en `reposicion.ts`.
 */
export function semanaDatos(x: ExcelData, lunesIso: string): SemanaDatos {
  const dias = diasSemana(lunesDe(lunesIso));
  const { et0, preci } = x.clima_diario;
  const horas: Record<string, (number | null)[]> = {};
  for (const b of x.bloques) {
    const serie = x.registro_diario[b.codigo] ?? {};
    horas[b.codigo] = dias.map((d) => (d in serie ? serie[d] : null));
  }
  return {
    lunes: dias[0],
    dias,
    et0: dias.map((d) => etoRefDia(x, d)),
    // `0` en la serie del Excel es su forma de decir "sin dato" (ver climaDiario
    // más abajo, mismo criterio) — por eso `||` y no `??`.
    et0Real: dias.map((d) => et0[d] || null),
    lluvia: dias.map((d) => preci[d] ?? 0),
    horas,
  };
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

export function registroMensual(x: ExcelData, anio?: number): RegistroMes[] {
  const bs = bloques(x);
  const ppById = new Map(bs.map((b) => [b.id, b.ppSistemaMmh]));
  const haById = new Map(bs.map((b) => [b.id, b.superficieHa]));
  const excelById = new Map(x.bloques.map((b) => [b.codigo, b]));

  const out: RegistroMes[] = [];
  for (const [bloqueId, meses] of Object.entries(x.registro_mensual)) {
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

/** Override manual por bloque — ver `riegoLargo()`. */
export interface RiegoLargoOverrideValor {
  /** Fecha ISO fijada a mano. `null`/ausente = se sigue calculando. */
  proximo?: string | null;
  /** Ciclo en días (reemplaza el default de `CICLO_LARGO`). */
  frecuenciaDias?: number | null;
}

/**
 * `overrides`: bloqueId -> override manual (ver `RiegoLargoOverrideValor`).
 * `proximo` fijado a mano gana sobre el cálculo; `frecuenciaDias` cambia el
 * ciclo con el que se calcula `próximo = último + frecuencia` mientras no
 * haya un `proximo` fijado. `ultimo` siempre es el riego real, nunca editable.
 */
export function riegoLargo(
  x: ExcelData,
  overrides: Record<string, RiegoLargoOverrideValor> = {},
): RiegoLargoBloque[] {
  const t = hoy();
  return Object.entries(x.riego_largo).map(([bloqueId, rl]) => {
    const ov = overrides[bloqueId];
    const frecuenciaDias = ov?.frecuenciaDias ?? CICLO_LARGO;
    if (ov?.proximo) {
      return { bloqueId, ultimo: rl.ultimo, horas: rl.horas, frecuenciaDias, proximo: ov.proximo, diasParaProximo: diasEntre(t, ov.proximo) };
    }
    if (!rl.ultimo) {
      return { bloqueId, ultimo: null, horas: null, frecuenciaDias, proximo: null, diasParaProximo: null };
    }
    const proximo = sumarDias(rl.ultimo, frecuenciaDias);
    return { bloqueId, ultimo: rl.ultimo, horas: rl.horas, frecuenciaDias, proximo, diasParaProximo: diasEntre(t, proximo) };
  });
}

export function resumen(x: ExcelData, anioMes?: string): ResumenCampo {
  const mensual = registroMensual(x);
  const mesesDatos = [...new Set(mensual.map((m) => m.anioMes))].sort();
  const mes = anioMes ?? mesesDatos[mesesDatos.length - 1] ?? hoy().slice(0, 7);
  const mNum = Number(mes.split("-")[1]);

  const bs = bloques(x);
  const pls = plantillas(x);
  const etoMes = etoHistorico(x).find((e) => e.mesNum === mNum)?.promedio ?? null;

  const delMes = new Map(mensual.filter((r) => r.anioMes === mes).map((r) => [r.bloqueId, r]));
  const plById = (id: string) => pls.find((p) => p.id === (id.endsWith("O") ? "ORIENTE" : "PONIENTE"))!;

  const reposicionPorBloque = bs.map((b) => {
    const reg = delMes.get(b.id);
    const pm = plById(b.id).meses.find((mm) => mm.mesNum === mNum);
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
  for (const b of x.bloques) {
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

  const ultimas = Object.values(x.riego_largo)
    .map((l) => l.ultimo)
    .filter((v): v is string => !!v)
    .sort();
  const ultima = ultimas[ultimas.length - 1] ?? null;

  return {
    campoId: CAMPO_ID,
    anioMes: mes,
    reposicionMes: conRiego.length
      ? Math.round(conRiego.reduce((a, r) => a + r.reposicionPct, 0) / conRiego.length)
      : null,
    bloquesConRiego: conRiego.length,
    bloquesTotal: bs.length,
    demandaMes: etoMes != null ? Math.round(etoMes) : null,
    m3Mes: Math.round([...delMes.values()].reduce((a, r) => a + (r.m3Teoricos ?? 0), 0)) || null,
    ultimoRiegoLargo: ultima ? { fecha: ultima, diasAtras: Math.max(0, diasEntre(ultima, hoy())) } : null,
    reposicionPorBloque,
    temporadaPorBloque,
  };
}

// ================================================================ planificación

const trimMes = (s: string) => MES_NUM[s.trim()] ?? MES_NUM[s] ?? 0;
const zonaDe = (codigo: string): "ORIENTE" | "PONIENTE" =>
  codigo.trim().endsWith("O") ? "ORIENTE" : "PONIENTE";

/**
 * ETo histórico editable: parte de la tabla del Excel, le superpone los
 * `valores` que el usuario haya cambiado, y deriva el `promedio` de los años en
 * `aniosPromedio` (o el default: todos los años >= ETO_ANIO_DESDE y ya
 * completos). Ver PLANIFICACION_DISEÑO.md §4.2.
 */
export function etoHistoricoEditable(
  x: ExcelData,
  valores: Record<string, number | null> = {},
  aniosPromedioOv: number[] | null = null,
): EtoHistorico {
  const base = etoHistorico(x);
  const aniosSet = new Set<number>();

  const mesesConValores = base.map((m) => {
    const porAnio: Record<string, number | null> = { ...m.porAnio };
    for (const k of Object.keys(porAnio)) aniosSet.add(Number(k));
    for (const [key, val] of Object.entries(valores)) {
      const [yy, mm] = key.split("-").map(Number);
      if (mm === m.mesNum) {
        porAnio[String(yy)] = val;
        aniosSet.add(yy);
      }
    }
    return { mes: m.mes, mesNum: m.mesNum, porAnio };
  });

  const anios = [...aniosSet].filter((a) => Number.isFinite(a)).sort((a, b) => a - b);
  const anioTope = new Date().getUTCFullYear() - 1;
  const aniosPromedio =
    aniosPromedioOv && aniosPromedioOv.length
      ? [...aniosPromedioOv].sort((a, b) => a - b)
      : anios.filter((a) => a >= ETO_ANIO_DESDE && a <= anioTope);

  const meses: EtoHistoricoMes[] = mesesConValores.map((m) => {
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

/** ETo diaria de referencia = promedio mensual histórico ÷ días del mes. */
export function etoDiaRef(eto: EtoHistorico, iso: string): number | null {
  const [y, m] = iso.split("-").map(Number);
  const prom = eto.meses.find((e) => e.mesNum === m)?.promedio ?? null;
  if (prom == null) return null;
  const dias = new Date(y, m, 0).getDate();
  return Math.round((prom / dias) * 100) / 100;
}

/** zona -> (mes 1-12 -> % reposición en fracción), desde las plantillas del Excel. */
export function pctReposicionPorZona(x: ExcelData): Record<string, Record<number, number>> {
  const out: Record<string, Record<number, number>> = { ORIENTE: {}, PONIENTE: {} };
  for (const zona of ["ORIENTE", "PONIENTE"] as const) {
    for (const m of x.plantillas[zona].meses) {
      const mn = trimMes(m.mes);
      if (mn) out[zona][mn] = m.pct_reposicion ?? 1;
    }
  }
  return out;
}

/** bloqueId -> fecha ISO del último riego real anterior a `lunes` (o null). */
export function ultimoRiegoPrevio(x: ExcelData, lunes: string): Record<string, string | null> {
  const out: Record<string, string | null> = {};
  for (const b of x.bloques) {
    const serie = x.registro_diario[b.codigo] ?? {};
    let ultimo: string | null = null;
    for (const [fecha, h] of Object.entries(serie)) {
      if (fecha < lunes && (h ?? 0) > 0 && (ultimo === null || fecha > ultimo)) ultimo = fecha;
    }
    out[b.codigo] = ultimo;
  }
  return out;
}

/** Ayuda contextual (observaciones del Excel) por zona × mes, con overrides. */
export function ayudaContextual(
  x: ExcelData,
  textos: Record<string, string> = {},
  mesFiltro?: number,
): AyudaContextual[] {
  const out: AyudaContextual[] = [];
  for (const zona of ["ORIENTE", "PONIENTE"] as const) {
    for (const m of x.plantillas[zona].meses) {
      const mes = trimMes(m.mes);
      if (!mes || (mesFiltro && mes !== mesFiltro)) continue;
      const key = `${zona}-${mes}`;
      out.push({ zona, mes, texto: textos[key] ?? m.observaciones ?? "" });
    }
  }
  return out;
}

/** Lecturas del caudalímetro por bloque/mes, con su equivalente en mm. */
export function caudalimetro(x: ExcelData, anio = 2026): CaudalimetroMes[] {
  const haById = new Map(x.bloques.map((b) => [b.codigo, b.superficie_ha]));
  const out: CaudalimetroMes[] = [];
  for (const b of x.bloques) {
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

export { zonaDe };
