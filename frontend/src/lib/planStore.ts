/**
 * Persistencia local (navegador) de lo que se edita en Planificación, para el
 * modo mock. Con backend real esto lo maneja `PlanStore` en el servidor.
 * Mismas formas que `backend/src/planificacion/plan-store.ts`.
 */
import type {
  AnotacionCelda,
  ConfigAuto,
  FertAplicacion,
  FertAplicador,
  FertProducto,
  FertSector,
  OrigenCelda,
  RiegosSemana,
  TurnosDatos,
} from "@/api/types";

export interface PlanGuardado {
  et0: (number | null)[];
  et0Real: (number | null)[];
  lluvia: (number | null)[];
  horas: Record<string, (number | null)[]>;
  origen: Record<string, (OrigenCelda | null)[]>;
  riegoLargoDia: Record<string, number | null>;
  config: ConfigAuto;
  anotaciones: Record<string, AnotacionCelda>;
  horasDisponiblesPorSector?: Record<string, (number | null)[]>;
  actualizadoEn?: string;
}

export interface EtoOverrides {
  valores: Record<string, number | null>; // "YYYY-MM" -> valor
  aniosPromedio: number[] | null;
}

export interface AyudaOverrides {
  textos: Record<string, string>; // "ZONA-MES" -> texto
}

/** Override manual por bloque. `proximo`/`frecuenciaDias` en null = calculado/default. */
export interface RiegoLargoOverrideValor {
  proximo: string | null;
  frecuenciaDias: number | null;
}

const K_PLAN = (campoId: string, lunes: string) => `corpia.plan.${campoId}.${lunes}`;
const K_ETO = (campoId: string) => `corpia.eto.${campoId}`;
const K_AYUDA = (campoId: string) => `corpia.ayuda.${campoId}`;
const K_RIEGO_LARGO = (campoId: string) => `corpia.riegoLargo.${campoId}`;
const K_PROGRAMA_DIARIO = (campoId: string, fecha: string) => `corpia.programaDiario.${campoId}.${fecha}`;

function leer<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function escribir(key: string, data: unknown): void {
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch {
    /* almacenamiento no disponible */
  }
}

// ------------------------------------------------------------------ plan semana
/** Días por semana de la última semana planificada así. */
export function ultimosRiegosSemana(campoId: string): RiegosSemana | null {
  const base = K_PLAN(campoId, "");
  const lunes = Object.keys(localStorage).filter((k) => k.startsWith(base)).map((k) => k.slice(base.length));
  for (const l of lunes.sort().reverse()) {
    const c = leerPlan(campoId, l)?.config;
    if (c?.modo === "semanal" && c.riegosSemana) return c.riegosSemana;
  }
  return null;
}

export const leerPlan = (campoId: string, lunes: string): PlanGuardado | null =>
  leer<PlanGuardado | null>(K_PLAN(campoId, lunes), null);

export const guardarPlan = (campoId: string, lunes: string, plan: PlanGuardado): void =>
  escribir(K_PLAN(campoId, lunes), plan);

export const hayPlanGuardado = (campoId: string, lunes: string): boolean => {
  try {
    return localStorage.getItem(K_PLAN(campoId, lunes)) != null;
  } catch {
    return false;
  }
};

// --------------------------------------------------------------- ETo histórico
export const leerEto = (campoId: string): EtoOverrides =>
  leer<EtoOverrides>(K_ETO(campoId), { valores: {}, aniosPromedio: null });

export const guardarEto = (campoId: string, ov: EtoOverrides): void =>
  escribir(K_ETO(campoId), ov);

// -------------------------------------------------------------- ayuda contextual
export const leerAyuda = (campoId: string): AyudaOverrides =>
  leer<AyudaOverrides>(K_AYUDA(campoId), { textos: {} });

export const guardarAyuda = (campoId: string, ov: AyudaOverrides): void =>
  escribir(K_AYUDA(campoId), ov);

// ------------------------------------------------------------- riego largo
/** bloqueId (código) -> override manual (ver `RiegoLargoOverrideValor`). */
export const leerRiegoLargo = (campoId: string): Record<string, RiegoLargoOverrideValor> =>
  leer<Record<string, RiegoLargoOverrideValor>>(K_RIEGO_LARGO(campoId), {});

export const guardarRiegoLargo = (campoId: string, ov: Record<string, RiegoLargoOverrideValor>): void =>
  escribir(K_RIEGO_LARGO(campoId), ov);

// ------------------------------------------------------------- programa diario
export interface TurnoGuardado {
  orden: number;
  horaInicio: string;
  bloques: string[]; // códigos
}

export interface ProgramaDiarioGuardado {
  /** Hora en que parte el día; sin ella (o null), formato anterior: desde las 17:00 del día antes. */
  inicio?: string | null;
  turnos: TurnoGuardado[];
  nota: string | null;
  actualizadoEn?: string;
}

export const leerProgramaDiario = (campoId: string, fecha: string): ProgramaDiarioGuardado | null => {
  const raw = leer<TurnoGuardado[] | ProgramaDiarioGuardado | null>(K_PROGRAMA_DIARIO(campoId, fecha), null);
  if (raw == null) return null;
  return Array.isArray(raw) ? { turnos: raw, nota: null } : raw; // Array.isArray: formato antiguo, sin nota
};

export const guardarProgramaDiario = (
  campoId: string,
  fecha: string,
  inicio: string | null,
  turnos: TurnoGuardado[],
  nota: string | null,
): void => escribir(K_PROGRAMA_DIARIO(campoId, fecha), { inicio, turnos, nota, actualizadoEn: new Date().toISOString() });

// ---------------------------------------------------------------- fertilización
/** Lo que se edita en Fertilización: aplicaciones propias y ajustes sobre lo importado del libro. */
export interface FertGuardado {
  aplicaciones: FertAplicacion[];
  /** Dosis cambiadas a mano: sector → mes → producto (null = sin dosis). */
  programa: Partial<Record<FertSector, Record<string, Record<string, number | null>>>>;
  /** Listas completas una vez editadas (sin editar: las del libro). */
  productos?: FertProducto[];
  aplicadores?: FertAplicador[];
  /** Cuenta contable cambiada a mano, por bloque. */
  cuentas?: Record<string, number | null>;
}

const K_FERT = (campoId: string) => `corpia.fert.${campoId}`;

export const leerFert = (campoId: string): FertGuardado => ({
  aplicaciones: [],
  programa: {},
  ...leer<Partial<FertGuardado>>(K_FERT(campoId), {}),
});

export const guardarFert = (campoId: string, datos: FertGuardado): void => escribir(K_FERT(campoId), datos);

// ---------------------------------------------------------------------- turnos
const K_TURNOS = (campoId: string) => `corpia.turnos.${campoId}`;

export const leerTurnos = (campoId: string): TurnosDatos | null => leer<TurnosDatos | null>(K_TURNOS(campoId), null);

export const guardarTurnos = (campoId: string, datos: TurnosDatos): void => escribir(K_TURNOS(campoId), datos);
