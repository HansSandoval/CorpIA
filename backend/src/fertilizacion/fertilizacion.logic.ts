/**
 * Reglas puras de la fertilización en el servidor (las de la orden del día viven en el frontend,
 * `lib/fertilizacion.ts`: aquí solo lo que el servidor tiene que decidir al guardar y al armar la
 * respuesta).
 */

/** Temporada (septiembre a abril) que contiene un mes YYYY-MM. */
export function temporadaDe(mes: string): { anioInicio: number; meses: string[]; etiqueta: string } {
  const anio = Number(mes.slice(0, 4));
  const num = Number(mes.slice(5, 7));
  const anioInicio = num >= 9 ? anio : anio - 1;
  const meses = [9, 10, 11, 12, 1, 2, 3, 4].map((m) => `${m >= 9 ? anioInicio : anioInicio + 1}-${String(m).padStart(2, "0")}`);
  return { anioInicio, meses, etiqueta: `${anioInicio}-${anioInicio + 1}` };
}

const masDias = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/**
 * ¿El ICC registra riego del bloque ese día? Se acepta el día anterior y el siguiente: el
 * aplicador anota el día calendario y el ICC carga lo de la noche a la jornada siguiente.
 * null cuando la fecha cae fuera de lo que cubren los informes cargados.
 */
export function riegoIccDe(
  bloque: string,
  fecha: string | null,
  regados: Set<string>,
  cobertura: { desde: string; hasta: string } | null,
): boolean | null {
  if (!fecha || !cobertura || fecha < cobertura.desde || fecha > cobertura.hasta) return null;
  return [0, -1, 1].some((n) => regados.has(`${bloque}|${masDias(fecha, n)}`));
}

/** Mes del programa al que se carga una aplicación hecha en `fecha`. */
export const mesDe = (fecha: string) => fecha.slice(0, 7);

/** ¿Es un id generado por la base (y no uno provisorio que puso la pantalla al agregar)? */
export const esUuid = (s: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
