/**
 * Edición a mano de la programación diaria — puro. Un riego son los turnos
 * seguidos con el mismo bloque («6001P» a las 08:00 y a las 09:00 = 2 h): se
 * mueve, se quita y se manda a otro día completo.
 */
export interface TurnoDia {
  orden: number;
  horaInicio: string;
  bloques: string[];
}

type SectorDe = (codigo: string) => string;

/** Primer turno y cuántas horas tiene el riego de `codigo` que pasa por `orden` (n = 0: no riega ahí). */
export function tramoDe(turnos: TurnoDia[], codigo: string, orden: number): { desde: number; n: number } {
  const riega = (o: number) => turnos[o]?.bloques.includes(codigo) ?? false;
  if (!riega(orden)) return { desde: orden, n: 0 };
  let desde = orden;
  while (riega(desde - 1)) desde--;
  let hasta = orden;
  while (riega(hasta + 1)) hasta++;
  return { desde, n: hasta - desde + 1 };
}

/** Lo que ocupa el sector de `codigo` en un turno (null = libre). */
const ocupante = (t: TurnoDia | undefined, codigo: string, sectorDe: SectorDe) =>
  t?.bloques.find((c) => sectorDe(c) === sectorDe(codigo)) ?? null;

/** Horas seguidas libres en el sector de `codigo` desde `orden`. */
export function libresDesde(turnos: TurnoDia[], codigo: string, orden: number, sectorDe: SectorDe): number {
  let n = 0;
  while (turnos[orden + n] && ocupante(turnos[orden + n], codigo, sectorDe) === null) n++;
  return n;
}

export const ponerRiego = <T extends TurnoDia>(turnos: T[], codigo: string, desde: number, n: number): T[] =>
  turnos.map((t, o) => (o >= desde && o < desde + n ? { ...t, bloques: [...t.bloques, codigo] } : t));

export function quitarRiego<T extends TurnoDia>(turnos: T[], codigo: string, orden: number): T[] {
  const { desde, n } = tramoDe(turnos, codigo, orden);
  return turnos.map((t, o) => (o >= desde && o < desde + n ? { ...t, bloques: t.bloques.filter((c) => c !== codigo) } : t));
}

/** Mueve el riego completo: la hora que se tomó (`de`) queda en `a`. null = no caben sus horas seguidas ahí. */
export function moverRiego<T extends TurnoDia>(turnos: T[], codigo: string, de: number, a: number, sectorDe: SectorDe): T[] | null {
  const { desde, n } = tramoDe(turnos, codigo, de);
  const destino = a - (de - desde);
  if (!n || destino < 0) return null;
  const sin = quitarRiego(turnos, codigo, de);
  return libresDesde(sin, codigo, destino, sectorDe) >= n ? ponerRiego(sin, codigo, destino, n) : null;
}

/**
 * Turno donde poner un riego de `n` horas: a la misma hora si se puede (la
 * madrugada siguiente solo si el riego ya llega hasta ahí); si no,
 * el primero donde quepa sin pasar de `maxLs`; si no, el primero donde quepa.
 */
export function buscarLugar(
  turnos: TurnoDia[],
  codigo: string,
  n: number,
  hora: string,
  sectorDe: SectorDe,
  caudalDe: (codigo: string) => number,
  maxLs: number,
): number | null {
  const caben = turnos.map((_, o) => o).filter((o) => libresDesde(turnos, codigo, o, sectorDe) >= n);
  const sinPasarse = (o: number) =>
    turnos.slice(o, o + n).every((t) => t.bloques.reduce((a, c) => a + caudalDe(c), caudalDe(codigo)) <= maxLs + 1e-6);
  const fin = turnos.reduce((a, t, o) => (t.bloques.length ? o + 1 : a), 0);
  const mismaHora = caben.find((o) => turnos[o].horaInicio === hora && (hora >= turnos[0].horaInicio || o <= fin));
  return mismaHora ?? caben.find(sinPasarse) ?? caben[0] ?? null;
}

/** Horas puestas de cada bloque. */
export function horasPuestas(turnos: TurnoDia[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const t of turnos) for (const c of t.bloques) out.set(c, (out.get(c) ?? 0) + 1);
  return out;
}
