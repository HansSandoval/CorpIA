/**
 * Qué hacer en `registro_riego` para que refleje lo que dice el ICC — puro.
 *
 * Manda la fuente más directa: el ICC reemplaza lo cargado a mano, y lo
 * reemplazado se recuerda para restituirlo si después se deshace la carga.
 * Como el riego del ICC se recalcula entero en cada carga, esto compara el
 * estado deseado con el que hay y devuelve solo las diferencias.
 */
import type { FuenteDato } from "@prisma/client";

/** Desde cuántas horas en el día un riego cuenta como riego largo (glosario del fundo: 6 h cada 15 días). */
export const HORAS_RIEGO_LARGO = 6;

export interface ClaveDia {
  /** Código del bloque. */
  bloque: string;
  fecha: string;
}

export interface RegistroExistente extends ClaveDia {
  horas: number;
  fuente: FuenteDato;
  esRiegoLargo: boolean;
}

export interface RegistroDeseado extends ClaveDia {
  horas: number;
  esRiegoLargo: boolean;
}

/** Lo que había antes de que el ICC lo reemplazara. */
export interface RegistroPrevio {
  horas: number;
  fuente: FuenteDato;
  esRiegoLargo: boolean;
}

export interface PlanRegistro {
  crear: RegistroDeseado[];
  actualizar: RegistroDeseado[];
  /** Filas del ICC que ya no corresponden y tenían un valor anterior: vuelve ese valor. */
  restaurar: (ClaveDia & RegistroPrevio)[];
  /** Filas del ICC que ya no corresponden y no reemplazaron nada. */
  borrar: ClaveDia[];
  /** Valor anterior a guardar junto al detalle del día (clave `bloque|fecha`). */
  previos: Map<string, RegistroPrevio>;
}

export const claveDia = (c: ClaveDia) => `${c.bloque}|${c.fecha}`;

export function planificarRegistro(
  deseados: RegistroDeseado[],
  existentes: RegistroExistente[],
  previosGuardados: Map<string, RegistroPrevio>,
): PlanRegistro {
  const plan: PlanRegistro = { crear: [], actualizar: [], restaurar: [], borrar: [], previos: new Map() };
  const actual = new Map(existentes.map((e) => [claveDia(e), e]));
  const quedan = new Set<string>();

  for (const d of deseados) {
    const k = claveDia(d);
    quedan.add(k);
    const e = actual.get(k);
    if (!e) {
      plan.crear.push(d);
      continue;
    }
    if (e.fuente !== "icc_pro") {
      plan.previos.set(k, { horas: e.horas, fuente: e.fuente, esRiegoLargo: e.esRiegoLargo });
      plan.actualizar.push(d);
      continue;
    }
    const previo = previosGuardados.get(k);
    if (previo) plan.previos.set(k, previo);
    if (e.horas !== d.horas || e.esRiegoLargo !== d.esRiegoLargo) plan.actualizar.push(d);
  }

  for (const e of existentes) {
    const k = claveDia(e);
    if (e.fuente !== "icc_pro" || quedan.has(k)) continue;
    const previo = previosGuardados.get(k);
    if (previo) plan.restaurar.push({ bloque: e.bloque, fecha: e.fecha, ...previo });
    else plan.borrar.push({ bloque: e.bloque, fecha: e.fecha });
  }
  return plan;
}
