/**
 * Turnos en el banco de pruebas: lo editado queda en el `localStorage`. El
 * riego sale de la programación diaria y de la planificación guardadas; las
 * semanas sin nada guardado llevan un riego estimado (variado, para ver todos
 * los casos del acuerdo).
 * Personas ficticias; tarifas de partida como en la hoja «NOVIEMBRE 26» del Excel de turnos.
 */
import { guardarTurnos, leerPlan, leerProgramaDiario, leerTurnos } from "@/lib/planStore";
import { diaDeTurno } from "@/lib/programaDiario";
import { lunesDe } from "@/lib/semana";
import { FESTIVOS_2026, REGLAS_INICIALES, aMin, sumar, diaSemana } from "@/lib/turnos";
import { ApiError } from "./client";
import { mockEncadenado } from "./mock";
import type { TurnosDatos, TurnosPersona, TurnosRiegoDia } from "./types";

const P = (id: string, nombre: string, rotacion: boolean, afp: number, movTurno = 0, extra: Partial<TurnosPersona> = {}): TurnosPersona => ({
  id,
  nombre,
  rotacion,
  desde: null,
  hasta: null,
  afp,
  movTurno,
  movTurnoFijo: 0,
  movHelada: 0,
  ausencias: [],
  ...extra,
});

const SEMILLA: TurnosDatos = {
  personas: [
    P("andres", "Andrés Muñoz", true, 0.1758, 2000, { movHelada: 2000 }),
    P("bruno", "Bruno Rojas", true, 0.1758, 3500, { movTurnoFijo: 15000 }),
    P("camilo", "Camilo Soto", true, 0.1845, 20000, { movHelada: 20000 }),
    P("diego", "Diego Vera", true, 0.1816, 6000),
    P("esteban", "Esteban Paz", true, 0.1816),
    P("fabian", "Fabián Lagos", false, 0.1816, 1800),
    P("gonzalo", "Gonzalo Ríos", false, 0.1845),
    P("hugo", "Hugo Tapia", false, 0.1816),
    P("ignacia", "Ignacia Mella", false, 0.1816),
    P("julian", "Julián Ortega", false, 0.1816),
    P("karina", "Karina Vidal", false, 0.1816),
  ],
  reglas: [REGLAS_INICIALES],
  festivos: FESTIVOS_2026,
  riego: {},
  turnos: {},
  celdas: {},
  pago: {},
  cambios: [],
};

export function mockTurnos(campoId: string): TurnosDatos {
  return leerTurnos(campoId) ?? structuredClone(SEMILLA);
}

export function mockGuardarTurnos(campoId: string, datos: TurnosDatos): TurnosDatos {
  const actual = leerTurnos(campoId)?.version;
  if (actual && datos.version !== actual) throw new ApiError(409, "Turnos cambió desde que se cargó.");
  guardarTurnos(campoId, { ...datos, version: new Date().toISOString() });
  return mockTurnos(campoId);
}

/** Número estable entre 0 y 1 para una fecha. */
function azar(fecha: string): number {
  let h = 2166136261;
  for (const c of fecha) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return ((h >>> 0) % 10000) / 10000;
}

const T = (a: string, z: string): [number, number] => [aMin(a) - (a >= "22:00" ? 1440 : 0), aMin(z) + (z <= a ? 1440 : 0)];

function riegoEstimado(fecha: string): [number, number][] {
  const r = azar(fecha);
  if (diaSemana(fecha) >= 5) {
    if (r < 0.3) return [];
    if (r < 0.55) return [T("08:30", "15:00")];
    if (r < 0.75) return [T("13:00", "21:30")];
    if (r < 0.9) return [T("08:30", "20:00")];
    return [T("06:00", "16:00")];
  }
  if (r < 0.45) return [T("08:30", "16:30")];
  if (r < 0.7) return [T("08:30", "20:30")];
  if (r < 0.8) return [T("08:30", "23:00")];
  if (r < 0.92) return [T("05:00", "21:00")];
  return [T("08:30", "14:00")];
}

/**
 * Riego por día calendario (00:00 → 24:00). Cada turno de la programación
 * diaria con bloques es una hora de riego.
 */
export function mockRiegoTurnos(campoId: string, desde: string, hasta: string): TurnosRiegoDia[] {
  const real = new Map<string, TurnosRiegoDia>();
  for (const d of mockEncadenado(campoId, sumar(desde, -1), sumar(hasta, 1))) {
    if (!leerProgramaDiario(campoId, d.fecha) && !leerPlan(campoId, lunesDe(d.fecha))) continue;
    if (!real.has(d.fecha)) real.set(d.fecha, { fecha: d.fecha, tramos: [], origen: d.origen });
    for (const h of d.horasConRiego) {
      const dia = sumar(d.fecha, diaDeTurno(h, d.inicio));
      const r = real.get(dia) ?? { fecha: dia, tramos: [], origen: d.origen };
      r.tramos.push([aMin(h), aMin(h) + 60]);
      real.set(dia, r);
    }
  }
  const out: TurnosRiegoDia[] = [];
  for (let f = desde; f <= hasta; f = sumar(f, 1)) {
    out.push(real.get(f) ?? { fecha: f, tramos: riegoEstimado(f), origen: "estimado" });
  }
  return out;
}
