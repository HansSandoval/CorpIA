/**
 * Turnos del personal de riego (lado servidor). El cálculo vive en el
 * frontend (`frontend/src/lib/turnos.ts`); acá solo se revisa la forma de lo
 * que se guarda y se arma el riego por día desde la programación diaria.
 */
import { INICIO_JORNADA } from "../contracts";

/** Lo más que se guarda del historial de cambios (los más nuevos primero). */
export const MAX_CAMBIOS = 300;
const MAX_PERSONAS = 200;
const MAX_TEXTO = 200;
const MAX_CLAVES = 5000;
const TIPOS = new Set(["noche", "dia", "tarde"]);
const CLAVES = new Set(["personas", "reglas", "festivos", "riego", "turnos", "celdas", "pago", "cambios", "publicado", "propuesta"]);

const FECHA = /^\d{4}-\d{2}-\d{2}$/;
const MES = /^\d{4}-\d{2}$/;
const HORA = /^\d{2}:\d{2}$/;

export class TurnosInvalidos extends Error {}

type Obj = Record<string, unknown>;
const esObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const esNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const esTexto = (v: unknown, max = MAX_TEXTO): v is string => typeof v === "string" && v.length <= max;

function falla(donde: string): never {
  throw new TurnosInvalidos(`Datos de turnos no válidos (${donde}).`);
}

function claves(o: Obj, donde: string, valida: (k: string) => boolean): string[] {
  const ks = Object.keys(o);
  if (ks.length > MAX_CLAVES) falla(`${donde}: demasiados elementos`);
  for (const k of ks) if (!valida(k)) falla(`${donde}: «${k.slice(0, 20)}»`);
  return ks;
}

/** Quién hace cada turno, por fecha: `{ "2026-12-01": { noche: ["id"] } }`. */
function asignaciones(v: unknown, donde: string): void {
  if (v === undefined) return;
  if (!esObj(v)) falla(donde);
  for (const f of claves(v, donde, (k) => FECHA.test(k))) {
    const dia = v[f];
    if (!esObj(dia)) falla(`${donde} ${f}`);
    for (const t of claves(dia, `${donde} ${f}`, (k) => TIPOS.has(k))) {
      const ids = dia[t];
      if (!Array.isArray(ids) || ids.length > 20 || !ids.every((id) => esTexto(id, 64))) falla(`${donde} ${f} ${t}`);
    }
  }
}

/**
 * Revisa la forma de los datos de turnos antes de guardarlos (lo que la
 * pantalla manda completo). No juzga las reglas: solo que la pantalla de
 * cualquier otra persona pueda leerlos sin romperse. Recorta el historial.
 */
export function validarTurnos(body: unknown): Obj {
  if (!esObj(body)) falla("no es un objeto");
  claves(body, "raíz", (k) => CLAVES.has(k));

  const { personas, reglas, festivos, riego, turnos, celdas, pago, cambios } = body;

  if (!Array.isArray(personas) || personas.length > MAX_PERSONAS) falla("personas");
  for (const p of personas) {
    if (!esObj(p) || !esTexto(p.id, 64) || !esTexto(p.nombre) || typeof p.rotacion !== "boolean") falla("persona");
    for (const k of ["afp", "movTurno", "movTurnoFijo", "movHelada"]) if (!esNum(p[k])) falla(`persona ${k}`);
    for (const k of ["desde", "hasta"]) if (p[k] != null && !(esTexto(p[k], 10) && FECHA.test(p[k] as string))) falla(`persona ${k}`);
    if (!Array.isArray(p.ausencias) || p.ausencias.length > 500) falla("ausencias");
    for (const a of p.ausencias) {
      if (!esObj(a) || !esTexto(a.desde, 10) || !esTexto(a.hasta, 10) || !FECHA.test(a.desde) || !FECHA.test(a.hasta)) falla("ausencia");
      if (a.motivo != null && !esTexto(a.motivo)) falla("ausencia motivo");
    }
  }

  if (!Array.isArray(reglas) || reglas.length < 1 || reglas.length > 100) falla("reglas");
  for (const r of reglas) {
    if (!esObj(r) || !esTexto(r.desde, 10) || !FECHA.test(r.desde)) falla("reglas desde");
    for (const [k, v] of Object.entries(r)) {
      if (k === "desde") continue;
      if (!(esNum(v) || (esTexto(v, 5) && HORA.test(v)))) falla(`reglas ${k.slice(0, 20)}`);
    }
  }

  if (!Array.isArray(festivos) || festivos.length > 1000) falla("festivos");
  for (const f of festivos) if (!esObj(f) || !esTexto(f.fecha, 10) || !FECHA.test(f.fecha) || !esTexto(f.nombre)) falla("festivo");

  if (!esObj(riego)) falla("riego");
  for (const f of claves(riego, "riego", (k) => FECHA.test(k))) {
    const r = riego[f];
    if (r !== null && !(esObj(r) && esNum(r.inicio) && esNum(r.fin) && r.inicio >= 0 && r.fin <= 1440 && r.inicio < r.fin)) falla(`riego ${f}`);
  }

  if (!esObj(turnos)) falla("turnos");
  asignaciones(turnos, "turnos");
  asignaciones(body.publicado, "entregado");
  asignaciones(body.propuesta, "propuesta");

  if (!esObj(celdas)) falla("celdas");
  for (const k of claves(celdas, "celdas", (x) => x.length <= 80)) {
    const c = celdas[k];
    if (!esObj(c)) falla("celda");
    for (const [campo, v] of Object.entries(c)) if (campo !== "he" || !(v === null || esNum(v))) falla("celda he");
  }

  if (!esObj(pago)) falla("pago");
  for (const m of claves(pago, "pago", (k) => MES.test(k))) {
    const porPersona = pago[m];
    if (!esObj(porPersona)) falla(`pago ${m}`);
    for (const pid of claves(porPersona, `pago ${m}`, (k) => k.length <= 64)) {
      const campos = porPersona[pid];
      if (!esObj(campos)) falla(`pago ${m}`);
      for (const [k, v] of Object.entries(campos)) if (!/^[C-D][A-Z]$/.test(k) || !(esNum(v) || esTexto(v))) falla(`pago ${m} ${k.slice(0, 4)}`);
    }
  }

  if (!Array.isArray(cambios)) falla("cambios");
  const recientes = cambios.slice(0, MAX_CAMBIOS).map((c) => {
    if (!esObj(c) || !esTexto(c.en, 40) || typeof c.por !== "string" || typeof c.que !== "string") falla("cambio");
    // Un texto largo del historial no debe impedir guardar los turnos: se acorta.
    return { en: c.en, por: c.por.slice(0, MAX_TEXTO), que: c.que.slice(0, 1000) };
  });

  return { ...body, cambios: recientes };
}

// ─────────────────────────────────────────────────────────── riego por día

export type OrigenRiegoTurnos = "programa" | "planificacion";

export interface TurnosRiegoDia {
  fecha: string;
  /** Minutos desde las 00:00 del día calendario. */
  tramos: [number, number][];
  /** «programa» si algo de ese día sale de una programación diaria guardada. */
  origen: OrigenRiegoTurnos;
}

export interface ProgramaParaTurnos {
  fecha: string;
  /** Guardado en la programación diaria, o el automático armado con la planificación. */
  origen: OrigenRiegoTurnos;
  turnos: { horaInicio: string; bloques: number }[];
}

const DIA_MS = 86_400_000;
export const sumarDias = (iso: string, n: number): string => new Date(Date.parse(`${iso}T00:00:00Z`) + n * DIA_MS).toISOString().slice(0, 10);
const aMin = (hhmm: string): number => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/**
 * Riego por día calendario (00:00 → 24:00) para Turnos. Cada turno de la
 * programación diaria con bloques es una hora de riego; la programación del
 * día F va de las 17:00 de F-1 a las 16:59 de F. Solo trae los días que
 * tienen algo programado.
 */
export function riegoParaTurnos(programas: ProgramaParaTurnos[], desde: string, hasta: string): TurnosRiegoDia[] {
  const porDia = new Map<string, [number, number][]>();
  const guardado = new Set<string>();
  for (const p of programas) {
    for (const t of p.turnos) {
      if (!t.bloques || !HORA.test(t.horaInicio)) continue;
      const dia = t.horaInicio >= INICIO_JORNADA ? sumarDias(p.fecha, -1) : p.fecha;
      if (dia < desde || dia > hasta) continue;
      const m = aMin(t.horaInicio);
      const lista = porDia.get(dia) ?? [];
      lista.push([m, Math.min(m + 60, 1440)]);
      porDia.set(dia, lista);
      if (p.origen === "programa") guardado.add(dia);
    }
  }
  return [...porDia.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([fecha, tramos]) => ({
      fecha,
      tramos: tramos.sort((a, b) => a[0] - b[0]),
      origen: guardado.has(fecha) ? ("programa" as const) : ("planificacion" as const),
    }));
}
