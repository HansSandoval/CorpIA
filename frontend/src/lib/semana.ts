/** Semanas lunes→domingo. Sin librería. */

const NOM_DIA = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];
const NOM_MES = [
  "ene", "feb", "mar", "abr", "may", "jun",
  "jul", "ago", "sep", "oct", "nov", "dic",
];
const NOM_DIA_LARGO = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
// "sept" en vez de "sep" — así se ve en la hoja "PROGRAMA DIARIO" de origen.
const NOM_MES_PROGRAMA = [
  "ene", "feb", "mar", "abr", "may", "jun",
  "jul", "ago", "sept", "oct", "nov", "dic",
];

export interface Semana {
  /** ISO yyyy-mm-dd del lunes */
  lunes: string;
  /** los 7 días ISO, lunes→domingo */
  dias: string[];
  /** número de semana ISO 8601 */
  numero: number;
  anio: number;
  /** "24–30 nov" o "29 sep – 5 oct" */
  etiqueta: string;
  /** clave estable para persistencia */
  clave: string;
}

function parse(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d));
}
function fmt(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function lunesDe(iso: string): string {
  const d = parse(iso);
  const off = (d.getUTCDay() + 6) % 7; // lun=0
  d.setUTCDate(d.getUTCDate() - off);
  return fmt(d);
}

/**
 * Fecha de HOY en horario local (Chile) — nunca `toISOString()` (UTC): entre
 * ~20:00 y medianoche local ya es "mañana" en UTC, así que la app mostraría
 * el día siguiente como "hoy" durante la tarde/noche, justo cuando se arma
 * el riego nocturno (turnos desde las 17:00).
 */
export function isoHoy(): string {
  const d = new Date();
  const mes = String(d.getMonth() + 1).padStart(2, "0");
  const dia = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mes}-${dia}`;
}

function numeroISO(lunesIso: string): { numero: number; anio: number } {
  const d = parse(lunesIso);
  d.setUTCDate(d.getUTCDate() + 3); // jueves de la semana
  const anio = d.getUTCFullYear();
  const primerJueves = new Date(Date.UTC(anio, 0, 4));
  primerJueves.setUTCDate(primerJueves.getUTCDate() - ((primerJueves.getUTCDay() + 6) % 7) + 3);
  const numero = 1 + Math.round((d.getTime() - primerJueves.getTime()) / (7 * 864e5));
  return { numero, anio };
}

export function semanaDe(iso: string): Semana {
  const lunes = lunesDe(iso);
  const dias = Array.from({ length: 7 }, (_, i) => {
    const d = parse(lunes);
    d.setUTCDate(d.getUTCDate() + i);
    return fmt(d);
  });
  const { numero, anio } = numeroISO(lunes);
  const a = parse(dias[0]);
  const b = parse(dias[6]);
  const etiqueta =
    a.getUTCMonth() === b.getUTCMonth()
      ? `${a.getUTCDate()}–${b.getUTCDate()} ${NOM_MES[b.getUTCMonth()]}`
      : `${a.getUTCDate()} ${NOM_MES[a.getUTCMonth()]} – ${b.getUTCDate()} ${NOM_MES[b.getUTCMonth()]}`;
  return { lunes, dias, numero, anio, etiqueta, clave: `${anio}-W${String(numero).padStart(2, "0")}` };
}

export function moverSemana(s: Semana, delta: number): Semana {
  const d = parse(s.lunes);
  d.setUTCDate(d.getUTCDate() + delta * 7);
  return semanaDe(fmt(d));
}

/**
 * Mes (`YYYY-MM`) al que pertenece una semana: el de su jueves, como la
 * numeración ISO. Una semana que cruza de mes cuenta para el mes donde caen
 * más de sus días, así cada semana tiene un único mes.
 */
export function mesDeSemana(s: Semana): string {
  return s.dias[3].slice(0, 7);
}

/** Primera semana que empieza (lunes) dentro del mes `YYYY-MM`; su jueves siempre cae en ese mismo mes. */
export function primeraSemanaDelMes(anioMes: string): Semana {
  const con1 = semanaDe(`${anioMes}-01`);
  return con1.lunes.slice(0, 7) === anioMes ? con1 : moverSemana(con1, 1);
}

export function etiquetaDiaCorta(iso: string): { dia: string; num: number } {
  const d = parse(iso);
  return { dia: NOM_DIA[(d.getUTCDay() + 6) % 7], num: d.getUTCDate() };
}

export function esFinde(iso: string): boolean {
  const wd = parse(iso).getUTCDay();
  return wd === 0 || wd === 6;
}

export function sumarDias(iso: string, n: number): string {
  const d = parse(iso);
  d.setUTCDate(d.getUTCDate() + n);
  return fmt(d);
}

export function diasEntre(a: string, b: string): number {
  return Math.round((parse(b).getTime() - parse(a).getTime()) / 864e5);
}

export function fechaLarga(iso: string): string {
  const d = parse(iso);
  return `${d.getUTCDate()} ${NOM_MES[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** "jueves 10 sept 2026" — encabezado de la hoja de programación diaria. */
export function fechaCompleta(iso: string): string {
  const d = parse(iso);
  const dia = NOM_DIA_LARGO[(d.getUTCDay() + 6) % 7];
  return `${dia} ${d.getUTCDate()} ${NOM_MES_PROGRAMA[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

export { NOM_MES };
