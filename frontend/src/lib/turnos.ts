/**
 * Motor de turnos del personal de riego — puro (lo usan la pantalla y los tests).
 *
 * Reglas del acuerdo «Turnos de riego — acuerdo de funcionamiento»:
 * - Cada día es el día calendario (00:00–24:00): un día no tiene más de 24 h de
 *   riego. La noche del martes parte el martes a las 22:00 y termina el
 *   miércoles a las 08:00; cubre el riego de la madrugada del miércoles.
 * - Jornada (hábil, sin bono) o turno día (fin de semana / festivo) de 08:00 a
 *   17:15, tarde de 12:00 a 22:00 y noche de 22:00 a 08:00.
 * - El riego normal parte a las 08:00 con la jornada; la noche va solo si hay que
 *   regar antes (lo que no cabe en la jornada y la tarde).
 * - Tolerancia (20 min): el riego que parte hasta 20 min antes de las 08:00,
 *   o sigue hasta 20 min después de la jornada o de las 22:00, no pide otro turno.
 * - Reparto: parejo a fin de mes (primero la plata en bonos del mes, después
 *   las horas y las noches del mes).
 * - Riego después de las 22:00 lo cubre la tarde (horas extra sugeridas), salvo
 *   que esa noche vaya igual.
 * - Descanso mínimo entre turnos (8 h): después de la noche no trabaja ese día.
 * - Domingos libres al mes (2): cuenta como domingo trabajado cualquier hora de
 *   ese domingo (también la noche del sábado, que termina el domingo).
 * - Nadie trabaja los 7 días de una semana (lunes a domingo).
 * - Noches: parejas entre los caseteros, en tandas de hasta 3 seguidas y con no
 *   más de 2 semanas seguidas con noches (guías de trabajo por turnos: pocas
 *   noches seguidas y cambios graduales).
 * - Tardes y turnos día: al casetero con menos plata en bonos en el mes.
 * - Horas extra: solo se sugieren (tarde después de las 22:00 y exceso semanal
 *   sobre la base semanal, 42 h); no se suman. Las que se escriben a mano sí cuentan.
 * - Una semana entregada (PDF) queda fija: lo calculado ya no la cambia.
 * - El pago del mes replica las columnas CS–DN de la hoja «NOVIEMBRE 26».
 *
 * Lo puesto a mano (`TurnosDatos.riego/turnos/celdas/pago`) manda sobre todo; si
 * rompe una regla, el día lo avisa.
 */
import type {
  CampoPagoTurnos,
  TipoTurno,
  TurnosDatos,
  TurnosFestivo,
  TurnosPersona,
  TurnosReglas,
  TurnosRiegoDia,
} from "../api/types";

// ───────────────────────────────────────────────────────────── valores de partida

export type Reglas = Required<TurnosReglas>;

export const REGLAS_INICIALES: Reglas = {
  desde: "2026-01-01",
  llegadaMin: 30,
  jornadaInicio: "08:00",
  jornadaFin: "17:15",
  jornadaFinViernes: "16:45",
  horasJornada: 8.5,
  horasJornadaViernes: 8,
  diaInicio: "08:00",
  diaFin: "17:15",
  horasDia: 8.5,
  tardeInicio: "12:00",
  tardeFin: "22:00",
  horasTarde: 10,
  nocheFin: "08:00",
  horasNoche: 10,
  bonoCompleto: 12000,
  bonoTardeHabil: 5500,
  maxHeDia: 2,
  baseSemanal: 42,
  descansoMinHoras: 8,
  domingosLibres: 2,
  colacion: 2500,
  movDiaNormal: 5000,
  toleranciaMin: 20,
  maxNochesSeguidas: 3,
  maxSemanasNoche: 2,
  maxDiasSemana: 6,
};

/** Turnos de un campo que aún no tiene nada guardado: sin personas, con las reglas y festivos por defecto. */
export function turnosIniciales(): TurnosDatos {
  return { personas: [], reglas: [{ ...REGLAS_INICIALES }], festivos: [...FESTIVOS_2026], riego: {}, turnos: {}, celdas: {}, pago: {}, cambios: [] };
}

export const FESTIVOS_2026: TurnosFestivo[] = [
  { fecha: "2026-01-01", nombre: "Año Nuevo" },
  { fecha: "2026-04-03", nombre: "Viernes Santo" },
  { fecha: "2026-04-04", nombre: "Sábado Santo" },
  { fecha: "2026-05-01", nombre: "Día del Trabajo" },
  { fecha: "2026-05-21", nombre: "Glorias Navales" },
  { fecha: "2026-06-21", nombre: "Pueblos Indígenas" },
  { fecha: "2026-06-29", nombre: "San Pedro y San Pablo" },
  { fecha: "2026-07-16", nombre: "Virgen del Carmen" },
  { fecha: "2026-08-15", nombre: "Asunción de la Virgen" },
  { fecha: "2026-09-18", nombre: "Independencia Nacional" },
  { fecha: "2026-09-19", nombre: "Glorias del Ejército" },
  { fecha: "2026-10-12", nombre: "Encuentro de Dos Mundos" },
  { fecha: "2026-10-31", nombre: "Iglesias Evangélicas" },
  { fecha: "2026-11-01", nombre: "Todos los Santos" },
  { fecha: "2026-12-08", nombre: "Inmaculada Concepción" },
  { fecha: "2026-12-25", nombre: "Navidad" },
  { fecha: "2027-01-01", nombre: "Año Nuevo" },
];

// ─────────────────────────────────────────────────────────────── horas y fechas

export const aMin = (hhmm: string): number => {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
};

/** Minutos (pueden pasar de 1440) → "HH:MM" del reloj. */
export const aHora = (min: number): string => {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

const DIA_MS = 86_400_000;
const parse = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
const fmt = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const cacheSumar = new Map<string, string>();
export const sumar = (iso: string, n: number): string => {
  const k = iso + n;
  let v = cacheSumar.get(k);
  if (v === undefined) {
    if (cacheSumar.size > 200_000) cacheSumar.clear();
    v = fmt(parse(iso) + n * DIA_MS);
    cacheSumar.set(k, v);
  }
  return v;
};
const cacheDiaSemana = new Map<string, number>();
/** 0 = lunes … 6 = domingo. */
export const diaSemana = (iso: string): number => {
  let v = cacheDiaSemana.get(iso);
  if (v === undefined) {
    if (cacheDiaSemana.size > 50_000) cacheDiaSemana.clear();
    v = (new Date(parse(iso)).getUTCDay() + 6) % 7;
    cacheDiaSemana.set(iso, v);
  }
  return v;
};
const entre = (a: string, b: string) => Math.round((parse(b) - parse(a)) / DIA_MS);
export const finDeMes = (mes: string): string => sumar(`${sumar(`${mes}-28`, 4).slice(0, 7)}-01`, -1);
export const mesAnterior = (mes: string): string => sumar(`${mes}-01`, -1).slice(0, 7);
export const mesSiguiente = (mes: string): string => sumar(finDeMes(mes), 1).slice(0, 7);
export const lunesDe = (iso: string): string => sumar(iso, -diaSemana(iso));
const mediaHoraArriba = (min: number) => Math.ceil(min / 30 - 1e-9) / 2;
const DIA_CORTO = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];
const diaYNum = (f: string) => `${DIA_CORTO[diaSemana(f)]} ${Number(f.slice(8))}`;

/** Número de semana ISO (lunes a domingo), como «SEMANA 39» de la hoja de turnos. */
export function semanaIso(iso: string): number {
  const jueves = sumar(iso, 3 - diaSemana(iso));
  const primero = `${jueves.slice(0, 4)}-01-01`;
  return Math.floor(entre(primero, jueves) / 7) + 1;
}

/**
 * Días que hay que calcular para mostrar `mes`: desde el 1 de enero del año
 * del mes anterior (así el reparto y los descansos son siempre los mismos
 * sin importar qué mes se mire) hasta el lunes siguiente a la última semana
 * del mes (las semanas se ven completas y la noche del domingo necesita el
 * riego del lunes).
 */
export function rangoCalculo(mes: string): { desde: string; hasta: string } {
  const fin = finDeMes(mes);
  return { desde: `${mesAnterior(mes).slice(0, 4)}-01-01`, hasta: sumar(fin, 7 - diaSemana(fin)) };
}

const cacheReglas = new WeakMap<TurnosReglas[], Map<string, Reglas>>();
/** Las reglas vigentes en `fecha` (no modificar el objeto: se comparte). */
export function reglasEn(reglas: TurnosReglas[], fecha: string): Reglas {
  let porFecha = cacheReglas.get(reglas);
  if (!porFecha) cacheReglas.set(reglas, (porFecha = new Map()));
  const hecho = porFecha.get(fecha);
  if (hecho) return hecho;
  const orden = [...reglas].sort((a, b) => a.desde.localeCompare(b.desde));
  let r: TurnosReglas = orden[0] ?? REGLAS_INICIALES;
  for (const v of orden) if (v.desde <= fecha) r = v;
  const out = { ...REGLAS_INICIALES, ...r };
  porFecha.set(fecha, out);
  return out;
}

export type TipoDia = "habil" | "sabado" | "domingo" | "festivo";

export function tipoDia(fecha: string, festivos: Set<string>): TipoDia {
  if (festivos.has(fecha)) return "festivo";
  const d = diaSemana(fecha);
  return d === 5 ? "sabado" : d === 6 ? "domingo" : "habil";
}

export function disponible(p: TurnosPersona, fecha: string): boolean {
  if (p.desde && fecha < p.desde) return false;
  if (p.hasta && fecha > p.hasta) return false;
  return !p.ausencias.some((a) => fecha >= a.desde && fecha <= a.hasta);
}

/** El domingo que toca un turno: el del mismo domingo o, si es la noche del sábado, el domingo en que termina. */
export function domingoQueToca(fecha: string, t: TipoTurno | "jornada"): string | null {
  const d = diaSemana(fecha);
  if (d === 6) return fecha;
  if (d === 5 && t === "noche") return sumar(fecha, 1);
  return null;
}

// ───────────────────────────────────────────────────────────────── resultado

export type Actividad = "jornada" | TipoTurno | "descanso";

export interface DiaTurnos {
  fecha: string;
  tipo: TipoDia;
  festivo: string | null;
  /** Riego del día calendario (minutos desde las 00:00). */
  riego: { inicio: number | null; fin: number | null; horas: number; origen: TurnosRiegoDia["origen"] | "manual" | "sin" };
  requerido: Record<TipoTurno, boolean>;
  /** Horas extra sugeridas de la tarde por riego después de las 22:00 (no se suman). */
  heTarde: number;
  asignado: Record<TipoTurno, string[]>;
  manual: Record<TipoTurno, boolean>;
  /** El día es de una semana entregada (PDF): lo calculado no lo cambia. */
  entregado: boolean;
  avisos: string[];
}

export interface CeldaPersona {
  actividad: Actividad | null;
  /** Horas del turno de la columna «turno 12.000» (noche, turno día, tarde de fin de semana o festivo). */
  c12: number | null;
  /** Horas de la tarde en día hábil (columna «turno 5.500»). */
  c55: number | null;
  /** Horas extra escritas a mano (las únicas que se suman). */
  he: number | null;
  /** Horas extra sugeridas del día: la tarde después de las 22:00, máx. por día (no se suman). */
  heSugerida: number;
  manual: { he: boolean };
  /** De dónde sale la sugerencia de horas extra. */
  detalleHe: string;
}

export interface FilaPersona {
  persona: TurnosPersona;
  /** Por fecha: los días del mes y los de sus semanas completas. */
  celdas: Record<string, CeldaPersona>;
  /** Por semana: horas trabajadas, base y horas extra sugeridas de la semana (no se suman). */
  semanas: { lunes: string; horas: number; base: number; extra: number }[];
}

export interface FilaPago {
  persona: TurnosPersona;
  v: Record<Exclude<CampoPagoTurnos, "DN"> | "CX" | "CZ" | "DA" | "DL" | "DM", number> & { DN: string };
  manual: Partial<Record<CampoPagoTurnos, boolean>>;
}

export interface ResultadoTurnos {
  mes: string;
  fechas: string[];
  dias: DiaTurnos[];
  /** Los lunes de las semanas que tocan el mes. */
  semanas: string[];
  /** Todos los días de esas semanas (también los del mes anterior o siguiente). */
  diaDe: Record<string, DiaTurnos>;
  filas: FilaPersona[];
  pago: FilaPago[];
}

// ─────────────────────────────────────────────────────────────── línea de riego

type Tramo = [number, number];

function unir(tramos: Tramo[]): Tramo[] {
  const s = tramos.filter(([a, b]) => b > a).sort((x, y) => x[0] - y[0]);
  const out: Tramo[] = [];
  for (const [a, b] of s) {
    const u = out[out.length - 1];
    if (u && a <= u[1]) u[1] = Math.max(u[1], b);
    else out.push([a, b]);
  }
  return out;
}

/** Riego dentro de [a, b), recortado. */
const lineaDe = (tramos: Tramo[]) => ({
  en(a: number, b: number): Tramo[] {
    const out: Tramo[] = [];
    for (const [x, y] of tramos) {
      if (y <= a || x >= b) continue;
      out.push([Math.max(x, a), Math.min(y, b)]);
    }
    return out;
  },
});

const minutos = (ts: Tramo[]) => ts.reduce((s, [a, b]) => s + b - a, 0);

// ─────────────────────────────────────────────────────────────────── cálculo

interface Trabajo {
  act: Actividad;
  ini: number;
  fin: number;
  auto: boolean;
}

interface EstadoPersona {
  trabajo: Map<string, Trabajo>;
  plata: Map<string, number>; // por mes
  noches: Set<string>; // fechas de sus noches
  domingos: Set<string>; // domingos trabajados
}

const vacioTurno = <T>(f: () => T): Record<TipoTurno, T> => ({ noche: f(), dia: f(), tarde: f() });
/**
 * Veces que se reparte un mes para emparejar los bonos (queda el más parejo): la primera mitad
 * reparte parejo también los fines de semana; la segunda, si no alcanzó, deja mandar la plata.
 */
const INTENTOS_MES = 6;
const TIPOS: TipoTurno[] = ["noche", "dia", "tarde"];

export function calcularTurnos(mes: string, datos: TurnosDatos, riego: TurnosRiegoDia[]): ResultadoTurnos {
  const { desde, hasta } = rangoCalculo(mes);
  const fin = finDeMes(mes);
  const festivos = new Map(datos.festivos.map((f) => [f.fecha, f.nombre]));
  const setFestivos = new Set(festivos.keys());
  const personas = datos.personas;
  const caseteros = personas.filter((p) => p.rotacion);
  const nombreDe = new Map(personas.map((p) => [p.id, p.nombre.split(" ")[0]]));
  const publicado = datos.publicado ?? {};
  const propuesta = datos.propuesta ?? {};

  // Línea de riego en minutos absolutos desde las 00:00 de `desde`.
  const base = (f: string) => entre(desde, f) * 1440;
  const fuente = new Map(riego.map((r) => [r.fecha, r]));
  const tramos: Tramo[] = [];
  for (let f = desde; f <= sumar(hasta, 1); f = sumar(f, 1)) {
    const b = base(f);
    if (f in datos.riego) {
      const m = datos.riego[f];
      if (m) tramos.push([b + m.inicio, b + m.fin]);
    } else {
      for (const [a, z] of fuente.get(f)?.tramos ?? []) tramos.push([b + a, b + z]);
    }
  }
  const linea = lineaDe(unir(tramos));

  const estado = new Map<string, EstadoPersona>(
    personas.map((p) => [p.id, { trabajo: new Map(), plata: new Map(), noches: new Set(), domingos: new Set() }]),
  );
  const sumarMapa = (m: Map<string, number>, k: string, n: number) => m.set(k, (m.get(k) ?? 0) + n);
  const domingosDelMes = (m: string) => {
    let n = 0;
    for (let f = `${m}-01`; f.startsWith(m); f = sumar(f, 1)) if (diaSemana(f) === 6) n++;
    return n;
  };
  const domingosEn = (e: EstadoPersona, m: string) => [...e.domingos].filter((d) => d.startsWith(m)).length;
  /** Noches seguidas que lleva hasta el día anterior a `f`. */
  const nochesSeguidas = (e: EstadoPersona, f: string) => {
    let n = 0;
    while (e.noches.has(sumar(f, -(n + 1)))) n++;
    return n;
  };
  /** Semanas seguidas con noches que tendría si hace la noche de `f`. */
  const semanasConNoche = (e: EstadoPersona, f: string) => {
    const l = lunesDe(f);
    const tieneEn = (lunes: string) => [...Array(7)].some((_, k) => e.noches.has(sumar(lunes, k)));
    let n = 1;
    while (tieneEn(sumar(l, -7 * n))) n++;
    let k = 1;
    while (tieneEn(sumar(l, 7 * k))) k++;
    return n + k - 1;
  };
  // ── horas por persona y día
  const horasDe = (f: string, act: Actividad | null) => {
    if (!act || act === "descanso") return 0;
    const R = reglasEn(datos.reglas, f);
    if (act === "jornada") return diaSemana(f) === 4 ? R.horasJornadaViernes : R.horasJornada;
    return act === "noche" ? R.horasNoche : act === "dia" ? R.horasDia : R.horasTarde;
  };


  const dias = new Map<string, DiaTurnos>();

  /**
   * Calcula el día `f`. `ajuste`: plata que se le suma (o resta) a cada uno al elegir, para emparejar
   * el mes. `findesPrimero`: en fin de semana o festivo, primero quien lleva menos de esos turnos.
   */
  const procesarDia = (f: string, ajuste: Map<string, number>, findesPrimero: boolean) => {
    const R = reglasEn(datos.reglas, f);
    const b = base(f);
    const tipo = tipoDia(f, setFestivos);
    const habil = tipo === "habil";
    const viernes = diaSemana(f) === 4;
    const tol = R.toleranciaMin;
    const posIni = aMin(R.jornadaInicio) + R.llegadaMin;
    const finMedio = habil ? aMin(viernes ? R.jornadaFinViernes : R.jornadaFin) : aMin(R.diaFin);
    const tardeIni = aMin(R.tardeInicio);
    const tardeFin = aMin(R.tardeFin);

    // La noche de hoy (22:00 → 08:00 de mañana) va solo si el riego no cabe en la jornada y la
    // tarde: si mañana hay que regar antes de que llegue la jornada (08:00, menos la tolerancia).
    const fSig = sumar(f, 1);
    const Rs = reglasEn(datos.reglas, fSig);
    const limiteSig = aMin(Rs.jornadaInicio) - Rs.toleranciaMin;
    const madrugadaSig = linea.en(b + 1440, b + 1440 + limiteSig);

    const despues = linea.en(b + finMedio + tol, b + tardeFin);
    const tardia = linea.en(b + tardeFin, b + 1440);

    const requerido: Record<TipoTurno, boolean> = { noche: madrugadaSig.length > 0, tarde: despues.length > 0, dia: false };
    let heTarde = 0;
    if (tardia.length && !requerido.noche) {
      const exceso = tardia[tardia.length - 1][1] - (b + tardeFin);
      if (exceso > tol) {
        requerido.tarde = true;
        heTarde = mediaHoraArriba(exceso);
      }
    }
    if (!habil) {
      const medio = linea.en(b + posIni - tol, b + finMedio + tol);
      const antesTarde = linea.en(b + posIni - tol, b + tardeIni + R.llegadaMin);
      requerido.dia = medio.length > 0 && !(requerido.tarde && antesTarde.length === 0);
    }

    const avisos: string[] = [];
    if (requerido.noche && madrugadaSig.length === 1 && b + 1440 + limiteSig - madrugadaSig[0][0] <= 30) {
      avisos.push(
        `La noche va por el riego del ${diaYNum(fSig)} desde las ${aHora(madrugadaSig[0][0] - b)}: si parte a las ${aHora(limiteSig)}, no hace falta.`,
      );
    }
    if (requerido.tarde && heTarde === 0 && despues.length === 1 && despues[0][0] === b + finMedio + tol && despues[0][1] - despues[0][0] <= 30) {
      avisos.push(
        `La tarde va porque el riego sigue hasta las ${aHora(despues[0][1] - b)}: si termina a las ${aHora(finMedio + tol)}, alcanza con ${habil ? "la jornada" : "el turno día"}.`,
      );
    }

    const vista = linea.en(b, b + 1440);
    const origen = f in datos.riego ? (datos.riego[f] ? "manual" : "sin") : vista.length ? (fuente.get(f)?.origen ?? "estimado") : "sin";

    const manualDia = datos.turnos[f] ?? {};
    const pubDia = publicado[f];
    const asignado = vacioTurno<string[]>(() => []);
    const manual = vacioTurno(() => false);

    const intervalo = (t: TipoTurno): [number, number] =>
      t === "noche"
        ? [b + tardeFin, b + 1440 + aMin(R.nocheFin)]
        : t === "dia"
          ? [b + aMin(R.diaInicio), b + aMin(R.diaFin)]
          : [b + tardeIni, b + tardeFin + heTarde * 60];
    const monto = (t: TipoTurno) => (t === "tarde" && habil ? R.bonoTardeHabil : R.bonoCompleto);
    const mesF = f.slice(0, 7);

    const registrar = (pid: string, t: TipoTurno, auto: boolean) => {
      const e = estado.get(pid);
      if (!e) return;
      if (e.trabajo.has(f)) avisos.push(`${nombreDe.get(pid)} queda en dos turnos el mismo día.`);
      const [ini, fn] = intervalo(t);
      e.trabajo.set(f, { act: t, ini, fin: fn, auto });
      sumarMapa(e.plata, mesF, monto(t));
      if (t === "noche") e.noches.add(f);
      const dom = domingoQueToca(f, t);
      if (dom) e.domingos.add(dom);
    };

    /** Fin del último trabajo antes de hoy (para el descanso). */
    const finAnterior = (e: EstadoPersona) => {
      let ultimo = -Infinity;
      for (let k = 1; k <= 2; k++) {
        const t = e.trabajo.get(sumar(f, -k));
        if (t && t.act !== "descanso") ultimo = Math.max(ultimo, t.fin);
      }
      return ultimo;
    };

    /** Días que trabajaría en la semana de `f` si hace un turno hoy (lo que viene: sus jornadas y lo puesto a mano). */
    const diasSemana = (p: TurnosPersona, e: EstadoPersona, t: TipoTurno) => {
      const l = lunesDe(f);
      let n = 0;
      for (let k = 0; k < 7; k++) {
        const d = sumar(l, k);
        if (d < f) {
          const w = e.trabajo.get(d);
          if (w && w.act !== "descanso") n++;
        } else if (d === f) n++;
        else {
          const aMano = TIPOS.some((x) => (datos.turnos[d]?.[x] ?? publicado[d]?.[x])?.includes(p.id));
          const jornada = tipoDia(d, setFestivos) === "habil" && disponible(p, d) && !(t === "noche" && d === sumar(f, 1));
          if (aMano || (p.rotacion && jornada)) n++;
        }
      }
      return n;
    };

    // 1° lo puesto a mano, después lo entregado.
    for (const t of TIPOS) {
      const ids = manualDia[t] ?? pubDia?.[t];
      if (ids === undefined) continue;
      manual[t] = manualDia[t] !== undefined;
      asignado[t] = ids.filter((id) => estado.has(id));
      for (const id of asignado[t]) registrar(id, t, false);
    }

    // 2° lo automático: noche, tarde, día.
    for (const t of ["noche", "tarde", "dia"] as TipoTurno[]) {
      if (manualDia[t] !== undefined || pubDia || !requerido[t]) continue;
      const [ini] = intervalo(t);
      const dom = domingoQueToca(f, t);
      const candidatos: { p: TurnosPersona; e: EstadoPersona }[] = [];
      for (const p of caseteros) {
        const e = estado.get(p.id)!;
        if (!disponible(p, f) || e.trabajo.has(f)) continue;
        if (t === "noche" && !disponible(p, fSig)) continue;
        if (ini - finAnterior(e) < R.descansoMinHoras * 60) continue;
        if (dom && !e.domingos.has(dom) && domingosEn(e, dom.slice(0, 7)) >= domingosDelMes(dom.slice(0, 7)) - R.domingosLibres) continue;
        if (diasSemana(p, e, t) > R.maxDiasSemana) continue;
        if (t === "noche") {
          if (nochesSeguidas(e, f) >= R.maxNochesSeguidas) continue;
          if (semanasConNoche(e, f) > R.maxSemanasNoche) continue;
        }
        candidatos.push({ p, e });
      }
      if (!candidatos.length) {
        avisos.push(`Nadie cumple las reglas para ${t === "dia" ? "el turno día" : `la ${NOMBRE_TURNO[t]}`}: hay que ponerlo a mano.`);
        continue;
      }
      /**
       * Lo que lleva en el mes hasta ayer (el reparto apunta a quedar parejo a fin de mes): horas,
       * noches y turnos de fin de semana o festivo (para repartirlos parejo).
       */
      const llevaMes = (e: EstadoPersona) => {
        let horas = 0;
        let noches = 0;
        let findes = 0;
        for (let d = `${mesF}-01`; d < f; d = sumar(d, 1)) {
          const w = e.trabajo.get(d);
          if (!w) continue;
          horas += horasDe(d, w.act);
          if (e.noches.has(d)) noches++;
          if (w.act !== "jornada" && w.act !== "descanso" && tipoDia(d, setFestivos) !== "habil") findes++;
        }
        return { horas, noches, findes };
      };
      const lleva = new Map(candidatos.map(({ p, e }) => [p.id, llevaMes(e)]));
      const minNoches = Math.min(...[...lleva.values()].map((x) => x.noches));
      const antes = propuesta[f]?.[t];
      const clave = ({ p, e }: { p: TurnosPersona; e: EstadoPersona }): number[] => {
        // Primero quien ya lo tenía en la propuesta anterior: un cambio a mano no reordena el resto.
        const sigueIgual = antes?.includes(p.id) ? 0 : 1;
        const plata = (e.plata.get(mesF) ?? 0) + (ajuste.get(p.id) ?? 0);
        const doms = domingosEn(e, mesF);
        const { horas, noches, findes } = lleva.get(p.id)!;
        if (t !== "noche") {
          if (habil) return [sigueIgual, plata, horas, noches, doms];
          return findesPrimero ? [sigueIgual, findes, plata, horas, doms] : [sigueIgual, plata, findes, horas, doms];
        }
        // Sigue con las noches quien venía haciéndolas (cambios graduales), sin pasarse de su parte;
        // si no, la toma quien lleva menos plata en el mes.
        const sigue = e.noches.has(sumar(f, -1)) && noches < minNoches + R.maxNochesSeguidas;
        return [sigueIgual, sigue ? 0 : 1, plata, noches, horas, doms];
      };
      let mejor = candidatos[0];
      let claveMejor = clave(mejor);
      for (const c of candidatos.slice(1)) {
        const k = clave(c);
        if (menor(k, claveMejor)) [mejor, claveMejor] = [c, k];
      }
      asignado[t] = [mejor.p.id];
      registrar(mejor.p.id, t, true);
    }

    // 3° la jornada normal de los caseteros en día hábil.
    if (habil) {
      const ji = b + aMin(R.jornadaInicio);
      const jf = b + finMedio;
      for (const p of caseteros) {
        const e = estado.get(p.id)!;
        if (!disponible(p, f) || e.trabajo.has(f)) continue;
        if (ji - finAnterior(e) < R.descansoMinHoras * 60) {
          e.trabajo.set(f, { act: "descanso", ini: ji, fin: ji, auto: true });
          continue;
        }
        e.trabajo.set(f, { act: "jornada", ini: ji, fin: jf, auto: true });
      }
    }
    // Después de una noche, el día que no trabaja es descanso (no «libre»).
    for (const p of caseteros) {
      const e = estado.get(p.id)!;
      if (disponible(p, f) && !e.trabajo.has(f) && e.noches.has(sumar(f, -1))) e.trabajo.set(f, { act: "descanso", ini: b, fin: b, auto: true });
    }

    // Turnos puestos a mano que el riego no pide, o que quedaron sin nadie.
    for (const t of TIPOS) {
      const nomT = t === "dia" ? "turno día" : NOMBRE_TURNO[t];
      if (manual[t] && asignado[t].length && !requerido[t])
        avisos.push(`${asignado[t].map((id) => nombreDe.get(id)).join(" y ")} en ${nomT} sin que el riego lo pida (el bono se paga igual).`);
      if (requerido[t] && !asignado[t].length && (manual[t] || pubDia)) avisos.push(`Falta ${nomT}: quedó sin nadie.`);
    }

    dias.set(f, {
      fecha: f,
      tipo,
      festivo: festivos.get(f) ?? null,
      riego: {
        inicio: vista.length ? vista[0][0] - b : null,
        fin: vista.length ? vista[vista.length - 1][1] - b : null,
        horas: Math.round((minutos(vista) / 60) * 10) / 10,
        origen,
      },
      requerido,
      heTarde,
      asignado,
      manual,
      entregado: !!pubDia,
      avisos,
    });
  };

  // ── mes a mes: se reparte, se mira cuánto quedó de bonos y, si quedó disparejo, se vuelve a
  // repartir ese mes dándole prioridad a quien quedó corto (hasta INTENTOS_MES veces; queda el mejor).
  const clonarEstado = () =>
    new Map(
      [...estado].map(([id, e]) => [
        id,
        { trabajo: new Map(e.trabajo), plata: new Map(e.plata), noches: new Set(e.noches), domingos: new Set(e.domingos) },
      ]),
    );
  const ponerEstado = (copia: Map<string, EstadoPersona>) => {
    for (const [id, e] of copia) {
      const x = estado.get(id)!;
      x.trabajo = new Map(e.trabajo);
      x.plata = new Map(e.plata);
      x.noches = new Set(e.noches);
      x.domingos = new Set(e.domingos);
    }
  };
  /**
   * Cuán parejo quedó el mes en bonos: a cada casetero le toca en proporción a los días que estuvo
   * disponible. `desvio` es lo que cada uno lleva de más (o de menos) y `brecha`, la distancia entre
   * el que más y el que menos. `nochesDe`: cuántas noches de más tiene el que más tiene (sobre lo
   * parejo que se acepta). `faltan`: turnos que nadie pudo tomar.
   */
  const medirMes = (m: string, f: string, finM: string) => {
    const filas: { id: string; plata: number; noches: number; disp: number }[] = [];
    for (const p of caseteros) {
      const e = estado.get(p.id)!;
      let disp = 0;
      let noches = 0;
      for (let d = f; d < finM; d = sumar(d, 1)) {
        if (disponible(p, d)) disp++;
        if (e.noches.has(d)) noches++;
      }
      if (disp) filas.push({ id: p.id, plata: e.plata.get(m) ?? 0, noches, disp });
    }
    const totalDisp = filas.reduce((a, x) => a + x.disp, 0);
    const porDia = totalDisp ? filas.reduce((a, x) => a + x.plata, 0) / totalDisp : 0;
    const desvio = new Map(filas.map((x) => [x.id, x.plata - porDia * x.disp]));
    const v = [...desvio.values()];
    const nochesPorDia = totalDisp ? filas.reduce((a, x) => a + x.noches, 0) / totalDisp : 0;
    const dn = filas.map((x) => x.noches - nochesPorDia * x.disp);
    const nochesDe = dn.length ? Math.max(0, Math.max(...dn) - Math.min(...dn) - reglasEn(datos.reglas, f).maxNochesSeguidas) : 0;
    let faltan = 0;
    for (let d = f; d < finM; d = sumar(d, 1)) faltan += dias.get(d)?.avisos.filter((a) => a.startsWith("Nadie cumple")).length ?? 0;
    return { brecha: v.length ? Math.max(...v) - Math.min(...v) : 0, nochesDe, faltan, desvio };
  };

  for (let f = desde; f < hasta; ) {
    const m = f.slice(0, 7);
    let finM = sumar(finDeMes(m), 1);
    if (finM > hasta) finM = hasta;
    const inicio = clonarEstado();
    const ajuste = new Map<string, number>();
    let mejor: { puntaje: number[]; estado: Map<string, EstadoPersona>; dias: [string, DiaTurnos][] } | null = null;
    let faltanPrimero = 0;
    for (let intento = 0; intento < INTENTOS_MES; intento++) {
      if (intento > 0) ponerEstado(inicio);
      const diasMes: [string, DiaTurnos][] = [];
      for (let d = f; d < finM; d = sumar(d, 1)) {
        procesarDia(d, ajuste, intento < INTENTOS_MES / 2);
        diasMes.push([d, dias.get(d)!]);
      }
      const { brecha, nochesDe, faltan, desvio } = medirMes(m, f, finM);
      // Nunca más turnos sin nadie que el primer reparto; después noches parejas, menos turnos sin
      // nadie y, al final, la plata pareja.
      if (intento === 0) faltanPrimero = faltan;
      const puntaje = [Math.max(0, faltan - faltanPrimero), nochesDe, faltan, brecha];
      if (!mejor || menor(puntaje, mejor.puntaje)) mejor = { puntaje, estado: clonarEstado(), dias: diasMes };
      if (!faltan && !nochesDe && brecha <= reglasEn(datos.reglas, f).bonoTardeHabil) break;
      for (const [id, x] of desvio) ajuste.set(id, (ajuste.get(id) ?? 0) + x);
    }
    ponerEstado(mejor!.estado);
    for (const [d, dia] of mejor!.dias) dias.set(d, dia);
    f = finM;
  }

  // ── semanas que se muestran (las que tocan el mes, completas)
  const semanas: string[] = [];
  for (let l = lunesDe(`${mes}-01`); l <= fin; l = sumar(l, 7)) semanas.push(l);
  const visibles: string[] = [];
  for (const l of semanas) for (let k = 0; k < 7; k++) visibles.push(sumar(l, k));

  // ── avisos de reglas rotas (lo puesto a mano no se revisa al ponerlo)
  for (const p of personas) {
    const e = estado.get(p.id)!;
    const nom = nombreDe.get(p.id);
    const avisar = (f: string, texto: string) => {
      const d = dias.get(f);
      if (d && !d.avisos.includes(texto)) d.avisos.push(texto);
    };
    const trabajos = [...e.trabajo.entries()].filter(([, w]) => w.act !== "descanso").sort((a, b) => a[1].ini - b[1].ini);
    for (let i = 1; i < trabajos.length; i++) {
      const [f, w] = trabajos[i];
      if (!visibles.includes(f)) continue;
      const R = reglasEn(datos.reglas, f);
      const horas = (w.ini - trabajos[i - 1][1].fin) / 60;
      if (horas < R.descansoMinHoras) avisar(f, `${nom}: ${fmtNum(Math.max(0, horas))} h de descanso antes de su ${NOMBRE_ACTIVIDAD[w.act]} (mínimo ${R.descansoMinHoras} h).`);
    }
    for (const l of semanas) {
      const R = reglasEn(datos.reglas, l);
      const trab = [...Array(7)].map((_, k) => sumar(l, k)).filter((d) => (e.trabajo.get(d)?.act ?? "descanso") !== "descanso");
      if (trab.length > R.maxDiasSemana) avisar(trab[trab.length - 1], `${nom} trabaja ${trab.length} días en la semana del ${diaYNum(l)} (máximo ${R.maxDiasSemana}).`);
      for (let k = 0; k < 7; k++) {
        const f = sumar(l, k);
        if (!e.noches.has(f)) continue;
        if (nochesSeguidas(e, f) + 1 > R.maxNochesSeguidas) avisar(f, `${nom} lleva ${nochesSeguidas(e, f) + 1} noches seguidas (máximo ${R.maxNochesSeguidas}).`);
      }
      const nochesSem = [...Array(7)].map((_, k) => sumar(l, k)).filter((d) => e.noches.has(d));
      if (nochesSem.length) {
        let n = 1;
        const tieneEn = (lunes: string) => [...Array(7)].some((_, k) => e.noches.has(sumar(lunes, k)));
        while (tieneEn(sumar(l, -7 * n))) n++;
        if (n > R.maxSemanasNoche) avisar(nochesSem[0], `${nom} tiene noches ${n} semanas seguidas (máximo ${R.maxSemanasNoche}).`);
      }
    }
    // Un solo aviso por mes, en el domingo con que se pasa.
    const doms = [...e.domingos].sort();
    for (const m of new Set(doms.map((d) => d.slice(0, 7)))) {
      const delMes = doms.filter((d) => d.startsWith(m));
      const R = reglasEn(datos.reglas, `${m}-01`);
      const max = domingosDelMes(m) - R.domingosLibres;
      const n = delMes.length;
      const dom = delMes[max];
      if (n > max && visibles.includes(dom)) {
        const dia = e.trabajo.get(dom) ? dom : sumar(dom, -1);
        avisar(dia, `${nom} trabaja ${n} domingos de ${NOMBRE_MES[Number(m.slice(5)) - 1]} (le deben quedar ${R.domingosLibres} libres).`);
      }
    }
  }

  const fechasMes: string[] = [];
  for (let f = `${mes}-01`; f <= fin; f = sumar(f, 1)) fechasMes.push(f);

  const filas: FilaPersona[] = personas.map((p) => {
    const e = estado.get(p.id)!;
    const celdas: Record<string, CeldaPersona> = {};
    const semanasP: FilaPersona["semanas"] = [];
    for (const l of semanas) {
      const R = reglasEn(datos.reglas, l);
      let horas = 0;
      let baseSem = R.baseSemanal;
      for (let k = 0; k < 7; k++) {
        const f = sumar(l, k);
        const h = horasDe(f, e.trabajo.get(f)?.act ?? null);
        horas += h;
        if (k < 5 && (setFestivos.has(f) || !disponible(p, f))) baseSem -= horasDe(f, "jornada");
      }
      const extra = Math.max(0, horas - baseSem);
      semanasP.push({ lunes: l, horas, base: baseSem, extra });
    }
    for (const f of visibles) {
      const w = e.trabajo.get(f);
      const act = w?.act ?? null;
      const habil = dias.get(f)?.tipo === "habil";
      const h = horasDe(f, act);
      const c12 = act === "noche" || act === "dia" || (act === "tarde" && !habil) ? h : null;
      const c55 = act === "tarde" && habil ? h : null;
      const man = datos.celdas[`${p.id}|${f}`] ?? {};
      const manualHe = "he" in man;
      const heTarde = act === "tarde" ? Math.min(dias.get(f)?.heTarde ?? 0, reglasEn(datos.reglas, f).maxHeDia) : 0;
      celdas[f] = {
        actividad: act,
        c12,
        c55,
        he: manualHe ? (man.he ?? null) : null,
        heSugerida: heTarde,
        manual: { he: manualHe },
        detalleHe: heTarde ? `tarde después de las ${reglasEn(datos.reglas, f).tardeFin}: ${fmtNum(heTarde)} h` : "",
      };
    }
    return { persona: p, celdas, semanas: semanasP };
  });

  // ── pago del mes (columnas CS–DN): bonos por tipo de turno; horas extra solo las escritas a mano
  const Rmes = reglasEn(datos.reglas, `${mes}-01`);
  const pagoMes = datos.pago[mes] ?? {};
  const pago: FilaPago[] = filas
    .filter((fl) => fechasMes.some((f) => disponible({ ...fl.persona, ausencias: [] }, f)))
    .map(({ persona: p, celdas }) => {
      const ov = pagoMes[p.id] ?? {};
      const manualP: FilaPago["manual"] = {};
      const n = (c: CampoPagoTurnos, auto: number) => {
        const x = ov[c];
        if (typeof x === "number") {
          manualP[c] = true;
          return x;
        }
        return auto;
      };
      let co = 0, cp = 0, ct = 0, montoCo = 0, montoCp = 0;
      for (const f of fechasMes) {
        const c = celdas[f];
        const R = reglasEn(datos.reglas, f);
        if (c.c12 != null) { co++; montoCo += R.bonoCompleto; }
        if (c.c55 != null) { cp++; montoCp += R.bonoTardeHabil; }
        ct += c.he ?? 0;
      }
      const CO = n("CO", co);
      const CP = n("CP", cp);
      const CT = n("CT", ct);
      const CU = n("CU", CT);
      const CV = n("CV", manualP.CO ? CO * Rmes.bonoCompleto : montoCo);
      const CW = n("CW", manualP.CP ? CP * Rmes.bonoTardeHabil : montoCp);
      const CX = CV + CW;
      const CY = n("CY", p.afp);
      const CZ = CX * CY;
      const DB = n("DB", CO + CP);
      const DC = n("DC", DB * Rmes.colacion);
      const DD = n("DD", CO + CP);
      const DE = n("DE", DD * p.movTurno + (DD > 0 ? p.movTurnoFijo : 0));
      const DF = n("DF", 0);
      const DG = n("DG", DF * p.movHelada);
      const DH = n("DH", 0);
      const DI = n("DI", DH * Rmes.movDiaNormal);
      const DJ = n("DJ", 0);
      const DK = n("DK", p.afp);
      const DL = DJ * DK;
      const DN = typeof ov.DN === "string" ? ov.DN : "";
      if (typeof ov.DN === "string") manualP.DN = true;
      return {
        persona: p,
        v: { CO, CP, CT, CU, CV, CW, CX, CY, CZ, DA: CX + CZ, DB, DC, DD, DE, DF, DG, DH, DI, DJ, DK, DL, DM: DJ + DL, DN },
        manual: manualP,
      };
    });

  const diaDe: Record<string, DiaTurnos> = {};
  for (const f of visibles) {
    const d = dias.get(f);
    if (d) diaDe[f] = d;
  }
  return { mes, fechas: fechasMes, dias: fechasMes.map((f) => dias.get(f)!), semanas, diaDe, filas, pago };
}

function menor(a: number[], b: number[]): boolean {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] < b[i];
  return false;
}

/** ¿La persona aparece en las vistas? Los caseteros siempre; los demás si hacen algún turno en esas fechas. */
export function seMuestra(fl: FilaPersona, fechas: string[]): boolean {
  if (fl.persona.rotacion) return fechas.some((f) => disponible({ ...fl.persona, ausencias: [] }, f));
  return fechas.some((f) => {
    const a = fl.celdas[f]?.actividad;
    return a === "noche" || a === "dia" || a === "tarde";
  });
}

/**
 * Horas extra sugeridas del mes de una persona: las de cada día (tarde después
 * de las 22:00) más las de sus semanas sobre la base. Una semana es del mes de
 * su jueves, para no contarla dos veces. No se suman al pago.
 */
export function heSugeridasMes(fl: FilaPersona, mes: string): { dias: number; semanas: number; total: number } {
  let dias = 0;
  for (const [f, c] of Object.entries(fl.celdas)) if (f.startsWith(mes)) dias += c.heSugerida;
  const semanas = fl.semanas.filter((s) => sumar(s.lunes, 3).startsWith(mes)).reduce((t, s) => t + s.extra, 0);
  return { dias, semanas, total: dias + semanas };
}

export const NOMBRE_TURNO: Record<TipoTurno, string> = { noche: "noche", dia: "día", tarde: "tarde" };
const NOMBRE_ACTIVIDAD: Record<Actividad, string> = { noche: "noche", dia: "turno día", tarde: "tarde", jornada: "jornada", descanso: "descanso" };
const NOMBRE_MES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];

export const fmtNum = (n: number): string => String(Math.round(n * 100) / 100).replace(".", ",");

/** Interpreta lo que se escribe para el riego de un día calendario: de 00:00 a 24:00 («00:00» al final = medianoche). */
export function riegoDesdeHoras(inicio: string, fin: string): { inicio: number; fin: number } | null {
  if (!/^\d{1,2}:\d{2}$/.test(inicio) || !/^\d{1,2}:\d{2}$/.test(fin)) return null;
  const a = aMin(inicio);
  let z = aMin(fin);
  if (z === 0) z = 1440;
  if (a >= 1440 || z > 1440 || z <= a) return null;
  return { inicio: a, fin: z };
}
