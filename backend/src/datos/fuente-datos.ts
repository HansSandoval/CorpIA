/**
 * Fuente de los datos de riego que la app LEE: campos, bloques, plantillas,
 * ETo, clima y registro de riego. En producción es Postgres
 * (`FuentePostgres`); los tests usan la foto del Excel (`FuenteExcel`) sin
 * base. Los servicios dependen solo de esta interfaz.
 *
 * Las series de tiempo (clima, registro) se piden SIEMPRE por rango de fechas:
 * crecen día a día y no deben cargarse completas.
 */
import type {
  AyudaContextual,
  Bloque,
  Campo,
  CaudalimetroMes,
  ClimaDia,
  EtoHistorico,
  MesRegistro,
  Plantilla,
  RegistroDia,
  RegistroMes,
} from "../contracts";
import type { UltimoLargo } from "./calculos";

export const FUENTE_DATOS = Symbol("FUENTE_DATOS");

export interface FuenteDatos {
  campos(): Promise<Campo[]>;
  /** Bloques activos, en el orden de la planilla (sector, orientación, código). */
  bloques(campoId: string): Promise<Bloque[]>;
  /** ORIENTE, CENTRO, PONIENTE, con sus 12 meses en orden de temporada. */
  plantillas(campoId: string): Promise<Plantilla[]>;
  etoHistorico(campoId: string): Promise<EtoHistorico>;
  /** Textos de ayuda por zona × mes antes de las ediciones del usuario. */
  ayudaBase(campoId: string): Promise<AyudaContextual[]>;
  clima(campoId: string, desde?: string, hasta?: string): Promise<ClimaDia[]>;
  registroDiario(campoId: string, desde?: string, hasta?: string): Promise<RegistroDia[]>;
  registroMensual(campoId: string, desde?: string, hasta?: string): Promise<RegistroMes[]>;
  mesesConRegistro(campoId: string): Promise<MesRegistro[]>;
  /** Último riego largo real por bloque (código). */
  ultimosRiegosLargos(campoId: string): Promise<Record<string, UltimoLargo>>;
  /** Fecha del último riego real (> 0 h) anterior a `antesDe`, por bloque. */
  ultimoRiegoPrevio(campoId: string, antesDe: string): Promise<Record<string, string | null>>;
  caudalimetro(campoId: string, anio?: number): Promise<CaudalimetroMes[]>;
  /** Descarta lo cacheado de un campo tras editar datos de referencia (ej. ETo histórico). */
  invalidar?(campoId: string): void;
}
