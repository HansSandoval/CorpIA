/**
 * Punto único del motor: filas del informe -> eventos, ciclos y riego por
 * bloque y día. Puro (lo llaman el servicio de carga y los tests).
 *
 * Se le pasan SIEMPRE todos los eventos conocidos del campo, no solo los del
 * archivo recién subido: así un riego que empieza en un informe y cierra en el
 * siguiente se arma solo, y si mañana cambia el catálogo todo se reclasifica.
 */
import { agregar } from "./agregador.logic";
import { prepararCatalogo, type Catalogo } from "./catalogo";
import type { FilaInforme, ResultadoInforme } from "./modelo";
import { parear } from "./pareador.logic";
import { parsearEvento } from "./parser.logic";

/**
 * Desde esta hora un riego ya es del día siguiente de la planificación: queda
 * entre el último turno del programa diario (16:00) y el primero (17:00).
 * Ver `INICIO_JORNADA` y `TURNOS_BASE` en contracts.
 */
export const HORA_CORTE_JORNADA = "17:00";

/** Ver `OpcionesPareo.maxHorasAbierto`. El ciclo real más largo visto dura menos de 12 h de reloj. */
export const MAX_HORAS_CICLO_ABIERTO = 24;

export interface OpcionesMotor {
  catalogo?: Catalogo;
  /** null = jornada por día calendario (como la app de escritorio). */
  horaCorte?: string | null;
  /** null = un ciclo abierto espera su finalizo para siempre (como la app de escritorio). */
  maxHorasAbierto?: number | null;
}

export function procesarInforme(filas: FilaInforme[], opciones: OpcionesMotor = {}): ResultadoInforme {
  const catalogo = opciones.catalogo ?? prepararCatalogo();
  const horaCorte = opciones.horaCorte === undefined ? HORA_CORTE_JORNADA : opciones.horaCorte;

  const maxHorasAbierto = opciones.maxHorasAbierto === undefined ? MAX_HORAS_CICLO_ABIERTO : opciones.maxHorasAbierto;

  const eventos = filas.map((f) => parsearEvento(f, catalogo));
  const { ciclos, anomalias } = parear(eventos, horaCorte, { maxHorasAbierto });

  return {
    eventos,
    ciclos,
    anomalias,
    riegos: agregar(ciclos),
    noClasificados: eventos.filter((e) => e.tipo === "no_clasificado"),
    fallas: eventos.filter((e) => e.estado === "espera" || e.falla !== ""),
  };
}

/**
 * Qué medida cuenta como "horas regadas" para el resto de la app (registro,
 * cumplimiento, resumen). Las dos se guardan siempre.
 *
 * - `reloj`: tiempo entre `inicio` y `finalizo`. Coincide con el registro que
 *   llevaba el fundo en 717 de 891 días-bloque (abr–ago 2026), incluidos los
 *   riegos largos.
 * - `contador`: diferencia de `Agua Restante` (el criterio de la app de
 *   escritorio). Coincide en 536 de 891 y deja en ~2 h los riegos largos de 8 h.
 */
export const HORAS_REGADAS_SEGUN: "reloj" | "contador" = "reloj";

/** Horas regadas de un bloque en un día según `HORAS_REGADAS_SEGUN`; si esa medida falta, la otra. */
export function horasRegadas(
  r: { horasReloj: number | null; horasContador: number | null },
  segun: "reloj" | "contador" = HORAS_REGADAS_SEGUN,
): number | null {
  return segun === "reloj" ? (r.horasReloj ?? r.horasContador) : (r.horasContador ?? r.horasReloj);
}
