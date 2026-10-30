/**
 * Cálculos de dominio que combinan datos ya leídos — sin saber de dónde salen
 * (Postgres en producción, el Excel en tests). Antes vivían en `mappers.ts`
 * atados a `ExcelData`; la lógica es la misma.
 */
import type {
  AyudaContextual,
  Bloque,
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
import { zonaDe } from "../contracts";
import { diasEntre, diasSemana, hoyLocal, lunesDe, sumarDias } from "../lib/fecha";

export const CICLO_LARGO = 15;
/** Piso de la ventana de años del promedio de ETo. Ver PLANIFICACION_DISEÑO.md Q4. */
export const ETO_ANIO_DESDE = 2023;

export const NOMBRE_MES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];
/** Orden de la temporada agrícola: mayo → abril. */
export const MESES_TEMPORADA = [5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3, 4];

export interface UltimoLargo {
  ultimo: string | null;
  horas: number | null;
}

/** Override manual del riego largo por bloque (ver `PlanStore.leerRiegoLargo`). */
export interface RiegoLargoOverrideValor {
  /** Fecha ISO fijada a mano. `null`/ausente = se sigue calculando. */
  proximo?: string | null;
  /** Ciclo en días (reemplaza el default de `CICLO_LARGO`). */
  frecuenciaDias?: number | null;
}

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Primer y último día (ISO) de la temporada mayo→abril que contiene `iso`. */
export function temporadaDe(iso: string): { desde: string; hasta: string } {
  const [y, m] = iso.split("-").map(Number);
  const inicio = m >= 5 ? y : y - 1;
  return { desde: `${inicio}-05-01`, hasta: `${inicio + 1}-04-30` };
}

/** Primer año de la planilla de ETo del fundo: la tabla muestra columnas desde acá aunque estén vacías. */
export const ETO_PRIMER_ANIO = 2016;

/**
 * 12 meses con una columna (vacía) por año, de `desde` a `hasta` — base para
 * `etoHistoricoEditable` cuando los valores vienen de la tabla: así la pantalla
 * de ETo muestra y deja completar también los años sin datos.
 */
export function mesesEtoVacios(desde = ETO_PRIMER_ANIO, hasta = desde - 1): EtoHistoricoMes[] {
  const porAnio = () => Object.fromEntries(Array.from({ length: Math.max(0, hasta - desde + 1) }, (_, i) => [String(desde + i), null]));
  return MESES_TEMPORADA.map((mesNum) => ({ mes: NOMBRE_MES[mesNum - 1], mesNum, porAnio: porAnio(), promedio: null }));
}

/**
 * ETo histórico: parte de `base` (meses con valores por año), le superpone
 * `valores` ("YYYY-MM" -> mm) y calcula el `promedio` con `aniosPromedio` (o el
 * default: años completos >= ETO_ANIO_DESDE). Ver PLANIFICACION_DISEÑO.md §4.2.
 */
export function etoHistoricoEditable(
  base: EtoHistoricoMes[],
  valores: Record<string, number | null> = {},
  aniosPromedioOv: number[] | null = null,
): EtoHistorico {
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
  const anioTope = Number(hoyLocal().slice(0, 4)) - 1;
  const aniosPromedio =
    aniosPromedioOv && aniosPromedioOv.length
      ? [...aniosPromedioOv].sort((a, b) => a - b)
      : anios.filter((a) => a >= ETO_ANIO_DESDE && a <= anioTope);

  const meses: EtoHistoricoMes[] = mesesConValores.map((m) => {
    const vals = aniosPromedio.map((a) => m.porAnio[String(a)]).filter((v): v is number => v != null);
    const promedio = vals.length ? r2(vals.reduce((s, v) => s + v, 0) / vals.length) : null;
    return { ...m, promedio };
  });
  return { anios, aniosPromedio, meses };
}

/** ETo diaria de referencia = promedio mensual histórico ÷ días del mes. */
export function etoDiaRef(eto: EtoHistorico, iso: string): number | null {
  const [y, m] = iso.split("-").map(Number);
  const prom = eto.meses.find((e) => e.mesNum === m)?.promedio ?? null;
  if (prom == null) return null;
  return r2(prom / new Date(y, m, 0).getDate());
}

/**
 * Punto de partida de una semana: ETo teórico (histórico), ETo real medido
 * (`null` si no hay), lluvia y el riego real registrado por bloque.
 */
export function semanaDatos(
  lunesIso: string,
  bloques: Bloque[],
  clima: ClimaDia[],
  registro: RegistroDia[],
  eto: EtoHistorico,
): SemanaDatos {
  const dias = diasSemana(lunesDe(lunesIso));
  const climaPorDia = new Map(clima.map((c) => [c.fecha, c]));
  const reg = new Map(registro.map((r) => [`${r.bloqueId}|${r.fecha}`, r.horasRiego]));
  const horas: Record<string, (number | null)[]> = {};
  for (const b of bloques) horas[b.codigo] = dias.map((d) => reg.get(`${b.codigo}|${d}`) ?? null);
  return {
    lunes: dias[0],
    dias,
    et0: dias.map((d) => etoDiaRef(eto, d)),
    // `0` del registro de la estación significa "sin dato" — por eso `||`.
    et0Real: dias.map((d) => climaPorDia.get(d)?.eto || null),
    lluvia: dias.map((d) => climaPorDia.get(d)?.precipitacionMm ?? 0),
    horas,
  };
}

/** zona -> (mes 1-12 -> % reposición en fracción). */
export function pctReposicionPorZona(plantillas: Plantilla[]): Record<string, Record<number, number>> {
  const out: Record<string, Record<number, number>> = { ORIENTE: {}, PONIENTE: {} };
  for (const zona of ["ORIENTE", "PONIENTE"] as const) {
    for (const m of plantillas.find((p) => p.id === zona)?.meses ?? []) {
      if (m.mesNum) out[zona][m.mesNum] = m.pctReposicion ?? 1;
    }
  }
  return out;
}

/** Textos de ayuda por zona × mes: base (observaciones de la plantilla) + ediciones del usuario. */
export function ayudaContextual(
  base: AyudaContextual[],
  textos: Record<string, string> = {},
  mesFiltro?: number,
): AyudaContextual[] {
  return base
    .filter((a) => !mesFiltro || a.mes === mesFiltro)
    .map((a) => ({ ...a, texto: textos[`${a.zona}-${a.mes}`] ?? a.texto }));
}

/**
 * Riego largo por bloque. `proximo` fijado a mano gana; si no, `último +
 * frecuencia` (15 días por defecto o el override). `ultimo` es siempre el riego
 * real, nunca editable.
 */
export function riegoLargo(
  codigos: string[],
  ultimos: Record<string, UltimoLargo>,
  overrides: Record<string, RiegoLargoOverrideValor> = {},
  hoy = hoyLocal(),
): RiegoLargoBloque[] {
  return codigos.map((bloqueId) => {
    const rl = ultimos[bloqueId] ?? { ultimo: null, horas: null };
    const ov = overrides[bloqueId];
    const frecuenciaDias = ov?.frecuenciaDias ?? CICLO_LARGO;
    if (ov?.proximo) {
      return { bloqueId, ultimo: rl.ultimo, horas: rl.horas, frecuenciaDias, proximo: ov.proximo, diasParaProximo: diasEntre(hoy, ov.proximo) };
    }
    if (!rl.ultimo) return { bloqueId, ultimo: null, horas: null, frecuenciaDias, proximo: null, diasParaProximo: null };
    const proximo = sumarDias(rl.ultimo, frecuenciaDias);
    return { bloqueId, ultimo: rl.ultimo, horas: rl.horas, frecuenciaDias, proximo, diasParaProximo: diasEntre(hoy, proximo) };
  });
}

/**
 * Indicadores del mes (`anioMes`, o el último con datos) y acumulado de la
 * temporada. `mensual` = registro mensual de la temporada que contiene el mes.
 */
export function resumen(p: {
  campoId: string;
  anioMes?: string;
  mensual: RegistroMes[];
  bloques: Bloque[];
  plantillas: Plantilla[];
  eto: EtoHistorico;
  caudalimetro: CaudalimetroMes[];
  ultimosLargos: Record<string, UltimoLargo>;
  hoy?: string;
}): ResumenCampo {
  const hoy = p.hoy ?? hoyLocal();
  const mesesDatos = [...new Set(p.mensual.map((m) => m.anioMes))].sort();
  const mes = p.anioMes ?? mesesDatos[mesesDatos.length - 1] ?? hoy.slice(0, 7);
  const mNum = Number(mes.split("-")[1]);
  const etoMes = p.eto.meses.find((e) => e.mesNum === mNum)?.promedio ?? null;

  const delMes = new Map(p.mensual.filter((r) => r.anioMes === mes).map((r) => [r.bloqueId, r]));
  const plantillaDe = (b: Bloque) => p.plantillas.find((pl) => pl.id === zonaDe(b));

  const reposicionPorBloque = p.bloques.map((b) => {
    const reg = delMes.get(b.id);
    const pm = plantillaDe(b)?.meses.find((mm) => mm.mesNum === mNum);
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
  // El promedio de reposición solo cuenta bloques con meta: un bloque sin plantilla (Clonal) no tiene 0 %, no tiene meta.
  const conMeta = conRiego.filter((r) => r.mmMeta > 0);

  const acum = new Map<string, { horas: number; mm: number }>();
  for (const r of p.mensual) {
    const a = acum.get(r.bloqueId) ?? { horas: 0, mm: 0 };
    a.horas += r.horas;
    a.mm += r.mmAplicados;
    acum.set(r.bloqueId, a);
  }
  const m3Real = new Map<string, number>();
  for (const c of p.caudalimetro) m3Real.set(c.bloqueId, (m3Real.get(c.bloqueId) ?? 0) + (c.m3 ?? 0));

  const temporadaPorBloque = p.bloques.map((b) => {
    const a = acum.get(b.id) ?? { horas: 0, mm: 0 };
    const m3 = m3Real.get(b.id);
    return {
      bloqueId: b.id,
      horas: Math.round(a.horas * 10) / 10,
      mmAplicados: Math.round(a.mm * 10) / 10,
      m3Reales: m3 ? Math.round(m3) : null,
    };
  });

  const ultimas = Object.values(p.ultimosLargos)
    .map((l) => l.ultimo)
    .filter((v): v is string => !!v)
    .sort();
  const ultima = ultimas[ultimas.length - 1] ?? null;

  return {
    campoId: p.campoId,
    anioMes: mes,
    reposicionMes: conMeta.length ? Math.round(conMeta.reduce((a, r) => a + r.reposicionPct, 0) / conMeta.length) : null,
    bloquesConRiego: conRiego.length,
    bloquesTotal: p.bloques.length,
    demandaMes: etoMes != null ? Math.round(etoMes) : null,
    m3Mes: Math.round([...delMes.values()].reduce((a, r) => a + (r.m3Teoricos ?? 0), 0)) || null,
    ultimoRiegoLargo: ultima ? { fecha: ultima, diasAtras: Math.max(0, diasEntre(ultima, hoy)) } : null,
    reposicionPorBloque,
    temporadaPorBloque,
  };
}
