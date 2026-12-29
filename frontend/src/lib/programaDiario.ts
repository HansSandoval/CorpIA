/**
 * Motor de la programación diaria — puro.
 *
 * Un día son 24 turnos de una hora, seguidos, desde la hora en que parte el
 * riego (`inicio`). Un bloque ocupa tantos turnos seguidos como horas riega:
 * 2 h son dos turnos («6001P» a las 08:00 y a las 09:00), que es como lo leen
 * los caseteros; la media hora no se anota (2,5 h → 2 turnos).
 *
 * `inicio` normal es `INICIO_DIA` (08:00). Si el riego del día anterior pasó
 * de medianoche, el del día parte apenas termina ese (`encadenarDias`).
 * `inicio: null` son los días guardados con el formato anterior, de las 17:00
 * del día antes a las 16:59: se siguen leyendo tal como se guardaron.
 *
 * El automático (`generarProgramaDiario`) recorre las horas en orden. En cada
 * una abre, en los sectores libres, los bloques que caben sin pasar de
 * CAUDAL_MAX_LS (a lo más uno por sector). Prueba varias formas de elegir y se
 * queda con la que termina antes.
 *
 * Port de `backend/src/programa-diario/programa-diario.logic.ts` — misma
 * lógica, duplicación deliberada (como `plan-auto.logic.ts` / `planAuto.ts`).
 */
import { CAUDAL_MAX_LS, CAUDAL_MIN_LS, INICIO_DIA, INICIO_JORNADA, TURNOS_BASE } from "@/api/types";

export interface TurnoGenerado {
  orden: number;
  bloques: string[];
}

export interface ResultadoAuto {
  turnos: TurnoGenerado[];
  avisos: string[];
}

const FORMATO_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;
const DIA_MIN = 1440;

const aMin = (hora: string): number => {
  const [h, m] = hora.split(":").map(Number);
  return h * 60 + m;
};
const aHora = (min: number): string => {
  const m = ((min % DIA_MIN) + DIA_MIN) % DIA_MIN;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

/** Las 24 horas de un día que parte a las `inicio`. */
export const horasDesde = (inicio: string): string[] => TURNOS_BASE.map((_, i) => aHora(aMin(inicio) + i * 60));

/** Turnos de una hora que ocupa un riego: las horas completas, al menos uno. */
export const turnosDeRiego = (horas: number | null | undefined): number => Math.max(1, Math.floor((horas ?? 1) + 1e-6));

/** Minutos desde que parte el día hasta `hora`. */
function minutosDeJornada(hora: string, inicio: string | null): number {
  return (((aMin(hora) - aMin(inicio ?? INICIO_JORNADA)) % DIA_MIN) + DIA_MIN) % DIA_MIN;
}

/** Día calendario de un turno, contado desde la fecha del programa: 0 ese día, 1 el siguiente, -1 el anterior. */
export function diaDeTurno(hora: string, inicio: string | null): number {
  if (inicio === null) return hora >= INICIO_JORNADA ? -1 : 0;
  return hora >= inicio ? 0 : 1;
}

/** Las horas con que se guardaron los días anteriores al cambio a hora exacta (17:30 … 16:30). */
const TURNOS_ANTERIORES = TURNOS_BASE.map((h) => h.replace(":00", ":30"));

/**
 * Hora de cada uno de los 24 turnos de un día, dado lo que hay guardado de
 * él. Lo no guardado (turno vacío con la hora de siempre) toma la hora base;
 * un día guardado con las horas de antes (y media) se sigue mostrando con ellas.
 */
export function horasDelDia(guardados: { orden: number; horaInicio: string }[], inicio: string | null): string[] {
  const anterior =
    inicio === null && guardados.length > 0 && guardados.every((t) => t.horaInicio === TURNOS_ANTERIORES[t.orden]);
  const horas = inicio !== null ? horasDesde(inicio) : [...(anterior ? TURNOS_ANTERIORES : TURNOS_BASE)];
  for (const t of guardados) if (t.orden >= 0 && t.orden < horas.length) horas[t.orden] = t.horaInicio;
  return horas;
}

export interface TurnoArmado {
  orden: number;
  horaInicio: string;
  bloques: string[];
}

/** Ordena los turnos por hora (desde que parte el día) y les vuelve a numerar el `orden`. */
export function ordenarPorHora<T extends { orden: number; horaInicio: string }>(turnos: T[], inicio: string | null): T[] {
  return [...turnos]
    .sort((a, b) => minutosDeJornada(a.horaInicio, inicio) - minutosDeJornada(b.horaInicio, inicio))
    .map((t, orden) => ({ ...t, orden }));
}

/**
 * Arma los 24 turnos de un día a partir de las horas de base y de lo editado
 * (`orden` + hora opcional + bloques). Una hora mal escrita o repetida es un
 * error: dos turnos a la misma hora no tienen sentido. El resultado sale
 * ordenado por hora, con el `orden` renumerado.
 */
export function armarTurnos(
  horasBase: readonly string[],
  editados: { orden: number; horaInicio?: string; bloques: string[] }[],
  inicio: string | null,
): TurnoArmado[] {
  const turnos: TurnoArmado[] = horasBase.map((horaInicio, orden) => ({ orden, horaInicio, bloques: [] }));
  for (const e of editados) {
    const t = turnos[e.orden];
    if (!t) continue;
    if (e.horaInicio !== undefined) t.horaInicio = e.horaInicio;
    t.bloques = e.bloques;
  }
  for (const t of turnos) {
    if (!FORMATO_HORA.test(t.horaInicio)) throw new Error(`Hora inválida: "${t.horaInicio}" (formato HH:MM).`);
  }
  const repetida = turnos.find((t, i) => turnos.findIndex((o) => o.horaInicio === t.horaInicio) !== i);
  if (repetida) throw new Error(`Dos turnos no pueden tener la misma hora (${repetida.horaInicio}).`);
  return ordenarPorHora(turnos, inicio);
}

/** Lo que hay que guardar de un día: los turnos con bloques o con una hora distinta de la base. */
export function turnosAGuardar(turnos: TurnoArmado[], inicio: string | null): TurnoArmado[] {
  const base = inicio !== null ? horasDesde(inicio) : TURNOS_BASE;
  return turnos.filter((t) => t.bloques.length > 0 || t.horaInicio !== base[t.orden]);
}

// ─────────────────────────────────────────────────────────────── automático

interface Riego {
  sector: string;
  codigo: string;
  caudal: number;
  turnos: number;
}

interface Intento {
  turnos: string[][];
  sinLugar: Riego[];
  /** Turnos con riego: cuanto menos, antes termina. */
  largo: number;
}

type Prioridad = (r: Riego, colaDelSector: Riego[]) => number;

const total = (rs: Riego[], de: (r: Riego) => number) => rs.reduce((a, r) => a + de(r), 0);

/** Qué sector se abre primero cuando no caben todos: el de más caudal, el que más horas debe o el que más agua debe. */
const PRIORIDADES: Prioridad[] = [
  (r) => r.caudal,
  (_, cola) => total(cola, (r) => r.turnos),
  (_, cola) => total(cola, (r) => r.turnos * r.caudal),
];

function intentar(riegos: Riego[], nTurnos: number, prioridad: Prioridad, saltarse: boolean): Intento {
  const colas = new Map<string, Riego[]>();
  for (const r of riegos) colas.set(r.sector, [...(colas.get(r.sector) ?? []), r]);
  const turnos: string[][] = Array.from({ length: nTurnos }, () => []);
  let abiertos: { riego: Riego; hasta: number }[] = [];
  let largo = 0;

  for (let t = 0; t < nTurnos; t++) {
    abiertos = abiertos.filter((a) => a.hasta > t);
    let suma = total(abiertos.map((a) => a.riego), (r) => r.caudal);
    const abrir = (riego: Riego) => {
      const cola = colas.get(riego.sector)!;
      cola.splice(cola.indexOf(riego), 1);
      abiertos.push({ riego, hasta: t + riego.turnos });
      suma += riego.caudal;
    };
    // Un riego no se corta: si no caben todas sus horas en lo que queda del día, no parte.
    const libres = [...colas.entries()]
      .filter(([s]) => !abiertos.some((a) => a.riego.sector === s))
      .map(([, cola]) => ({ cola, caben: cola.filter((r) => t + r.turnos <= nTurnos) }))
      .filter((l) => l.caben.length > 0)
      .sort((a, b) => prioridad(b.caben[0], b.cola) - prioridad(a.caben[0], a.cola));
    for (const { caben } of libres) {
      const riego = (saltarse ? caben : caben.slice(0, 1)).find((r) => suma + r.caudal <= CAUDAL_MAX_LS + 1e-6);
      if (riego) abrir(riego);
    }
    // Un bloque que solo ya pasa la meta se riega igual, sin compañía.
    if (!abiertos.length && libres.length) {
      abrir(libres.map((l) => l.caben[0]).reduce((a, b) => (b.caudal < a.caudal ? b : a)));
    }
    turnos[t] = abiertos.map((a) => a.riego.codigo);
    if (abiertos.length) largo = t + 1;
  }
  return { turnos, sinLugar: [...colas.values()].flat(), largo };
}

/** «08:00 a 10:00 (16.4), 14:00 (9.0)»: junta las horas seguidas con el mismo caudal. */
function listarHoras(filas: { orden: number; hora: string; suma: number }[]): string {
  const grupos: { desde: string; hasta: string; orden: number; suma: string }[] = [];
  for (const f of filas) {
    const u = grupos[grupos.length - 1];
    const suma = f.suma.toFixed(1);
    if (u && u.orden === f.orden - 1 && u.suma === suma) Object.assign(u, { hasta: f.hora, orden: f.orden });
    else grupos.push({ desde: f.hora, hasta: f.hora, orden: f.orden, suma });
  }
  return grupos.map((g) => `${g.desde === g.hasta ? g.desde : `${g.desde} a ${g.hasta}`} (${g.suma})`).join(", ");
}

/**
 * Reparte los bloques de cada sector en las horas del día, en orden desde la
 * primera. `horasPorBloque`: horas de riego de cada uno (sin ellas, una).
 */
export function generarProgramaDiario(
  bloquesPorSector: Record<string, string[]>,
  caudalPorBloque: Map<string, number>,
  horas: readonly string[] = horasDesde(INICIO_DIA),
  horasPorBloque: Record<string, number> = {},
): ResultadoAuto {
  const riegos: Riego[] = Object.entries(bloquesPorSector).flatMap(([sector, codigos]) =>
    [...new Set(codigos)].map((codigo) => ({
      sector,
      codigo,
      caudal: caudalPorBloque.get(codigo) ?? 0,
      turnos: turnosDeRiego(horasPorBloque[codigo]),
    })),
  );

  let mejor: Intento | null = null;
  for (const saltarse of [false, true]) {
    for (const p of PRIORIDADES) {
      const i = intentar(riegos, horas.length, p, saltarse);
      const [a, b] = [total(i.sinLugar, (r) => r.turnos), mejor ? total(mejor.sinLugar, (r) => r.turnos) : Infinity];
      if (!mejor || a < b || (a === b && i.largo < mejor.largo)) mejor = i;
    }
  }
  const { turnos, sinLugar } = mejor!;

  const sumas = turnos.map((bloques, orden) => ({
    orden,
    hora: horas[orden],
    n: bloques.length,
    suma: bloques.reduce((a, c) => a + (caudalPorBloque.get(c) ?? 0), 0),
  }));
  const avisos: string[] = [];
  const sobre = sumas.filter((s) => s.suma > CAUDAL_MAX_LS + 1e-6);
  const bajo = sumas.filter((s) => s.n > 0 && s.suma < CAUDAL_MIN_LS);
  if (sobre.length) avisos.push(`Sobre la meta de ${CAUDAL_MAX_LS} L/s: ${listarHoras(sobre)}.`);
  if (bajo.length) avisos.push(`Bajo la meta de ${CAUDAL_MIN_LS} L/s: ${listarHoras(bajo)}.`);
  if (sinLugar.length) {
    avisos.push(`No caben en las ${horas.length} horas del día: ${sinLugar.map((r) => `${r.codigo} (${r.turnos} h)`).join(", ")}.`);
  }
  return { turnos: turnos.map((bloques, orden) => ({ orden, bloques })), avisos };
}

// ─────────────────────────────────────────────────────── un día tras otro

/** Minutos desde las 00:00 de la fecha del programa hasta que termina su riego (null = no riega). */
export function finDelRiego(horasConRiego: string[], inicio: string | null): number | null {
  if (!horasConRiego.length) return null;
  return Math.max(...horasConRiego.map((h) => diaDeTurno(h, inicio) * DIA_MIN + aMin(h) + 60));
}

/** Hora a la que parte un día, según a qué hora terminó el riego del anterior. */
export function partidaTras(finAnterior: number | null): string {
  return finAnterior !== null && finAnterior > DIA_MIN ? aHora(finAnterior) : INICIO_DIA;
}

export interface DiaPorEncadenar {
  fecha: string;
  /** Lo guardado en la programación diaria; manda sobre la planificación. */
  guardado?: { inicio: string | null; horasConRiego: string[] };
  /** Lo planificado para ese día. */
  bloquesPorSector?: Record<string, string[]>;
  horasPorBloque?: Record<string, number>;
}

export interface DiaEncadenado {
  fecha: string;
  /** Hora a la que puede partir según el día anterior. */
  partida: string;
  inicio: string | null;
  horasConRiego: string[];
  origen: "programa" | "planificacion";
}

/**
 * Desde qué día hay que seguir el riego para saber a qué hora parte `desde`: el
 * último anterior que no depende del día previo (guardado, o sin riego). -1 = no
 * está entre `dias` y hay que mirar más atrás. Partir de un día cualquiera daría
 * una hora distinta según la fecha que se consulte.
 */
export function corteDeCadena(dias: DiaPorEncadenar[], desde: string): number {
  let i = dias.length - 1;
  while (i >= 0 && (dias[i].fecha >= desde || (!dias[i].guardado && Object.keys(dias[i].bloquesPorSector ?? {}).length > 0))) i--;
  return i;
}

/** Sigue el riego de un día al otro. `dias`: fechas seguidas, en orden. */
export function encadenarDias(dias: DiaPorEncadenar[], caudalPorBloque: Map<string, number>): DiaEncadenado[] {
  let fin: number | null = null;
  return dias.map((d) => {
    const partida = partidaTras(fin);
    let inicio: string | null = partida;
    let horasConRiego: string[] = [];
    if (d.guardado) {
      ({ inicio, horasConRiego } = d.guardado);
    } else if (d.bloquesPorSector && Object.keys(d.bloquesPorSector).length) {
      const horas = horasDesde(partida);
      const { turnos } = generarProgramaDiario(d.bloquesPorSector, caudalPorBloque, horas, d.horasPorBloque);
      horasConRiego = turnos.filter((t) => t.bloques.length > 0).map((t) => horas[t.orden]);
    }
    fin = finDelRiego(horasConRiego, inicio);
    return { fecha: d.fecha, partida, inicio, horasConRiego, origen: d.guardado ? "programa" : "planificacion" };
  });
}
