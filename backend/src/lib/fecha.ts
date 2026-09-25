/**
 * Fechas civiles `YYYY-MM-DD` — helpers centralizados para el backend (salvo
 * `planificacion/plan-auto.logic.ts`, que se mantiene autocontenido a
 * propósito: es puerto 1:1 de `frontend/src/lib/planAuto.ts` y duplica sus
 * propios helpers para poder compararse línea a línea con el original — ver
 * el comentario de ese archivo).
 *
 * Toda la aritmética de calendario pasa por `Date.UTC` sobre componentes ya
 * parseados — nunca `new Date(isoString)` (parseo ambiguo entre motores) y
 * nunca mezclar el "ahora" del proceso con `toISOString()` (eso da la fecha
 * en UTC, no en hora local — ver `hoyLocal`).
 */
const ISO_RE = /^\d{4}-\d{2}-\d{2}$/;
const DIA_MS = 86_400_000;

/** true si `iso` tiene forma YYYY-MM-DD y es una fecha civil real (rechaza 2024-02-30, mes 13, etc). */
export function esFechaIsoValida(iso: unknown): iso is string {
  if (typeof iso !== "string" || !ISO_RE.test(iso)) return false;
  const [y, m, d] = iso.split("-").map(Number);
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  // Date.UTC "normaliza" desbordes (ej. 31 de feb -> 2 o 3 de marzo); si el
  // resultado no coincide con lo pedido, la fecha no existía.
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Épocha UTC (ms) de una fecha civil ya validada. Lanza si `iso` no es válida. */
export function parseIso(iso: string): number {
  if (!esFechaIsoValida(iso)) throw new Error(`Fecha inválida: "${String(iso)}"`);
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, m - 1, d);
}

export function formatIso(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

export function sumarDias(iso: string, n: number): string {
  return formatIso(parseIso(iso) + n * DIA_MS);
}

/** Días de `a` a `b` (positivo si `b` es posterior). */
export function diasEntre(a: string, b: string): number {
  return Math.round((parseIso(b) - parseIso(a)) / DIA_MS);
}

/** El lunes de la semana ISO que contiene `iso`. */
export function lunesDe(iso: string): string {
  const ms = parseIso(iso);
  const dow = new Date(ms).getUTCDay(); // 0=domingo .. 6=sábado
  const offset = (dow + 6) % 7; // lunes=0
  return formatIso(ms - offset * DIA_MS);
}

export function diasSemana(lunesIso: string): string[] {
  return Array.from({ length: 7 }, (_, i) => sumarDias(lunesIso, i));
}

/**
 * Fecha de HOY en hora LOCAL del proceso — nunca `toISOString()` sobre
 * `new Date()` (UTC): en Chile, entre ~20:00 y medianoche local, eso ya
 * reporta el día siguiente.
 */
export function hoyLocal(): string {
  const d = new Date();
  const mes = String(d.getMonth() + 1).padStart(2, "0");
  const dia = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${mes}-${dia}`;
}

/** Número de semana ISO-8601 de `iso` (la semana 1 es la que contiene el primer jueves del año). */
export function numeroSemanaIso(iso: string): number {
  const jueves = parseIso(lunesDe(iso)) + 3 * DIA_MS;
  const anio = new Date(jueves).getUTCFullYear();
  return 1 + Math.floor((jueves - Date.UTC(anio, 0, 1)) / (7 * DIA_MS));
}
