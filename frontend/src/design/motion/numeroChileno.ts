/**
 * Lee un número ya formateado al estilo chileno («85,3», «1.234», «+3,2%», «0,0 h»).
 * Puro y sin React, para poder probarlo. Devuelve null si el texto no es un número
 * («—», «sin datos», «12 de 30»): en ese caso no se anima, se muestra tal cual.
 */
export interface NumeroLeido {
  /** Signo, tal como venía («+», «−», «±»); el valor va siempre en positivo. */
  prefijo: string;
  valor: number;
  decimales: number;
  /** Lo que sigue al número («%», « h», « m³»). */
  sufijo: string;
}

// signo opcional, enteros con puntos de miles, decimales con coma, y un sufijo corto
const PATRON = /^([+\-−±]?)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d+))?(\s?[%a-zA-Z³²/]{0,4})$/;

export function leerNumeroChileno(texto: string): NumeroLeido | null {
  const m = PATRON.exec(texto.trim());
  if (!m) return null;
  const [, signo, enteros, decimales = "", sufijo] = m;
  const valor = Number(`${enteros.replace(/\./g, "")}${decimales ? "." + decimales : ""}`);
  if (!Number.isFinite(valor)) return null;
  return { prefijo: signo === "-" ? "−" : signo, valor, decimales: decimales.length, sufijo };
}

/** El texto que muestra la animación en cada instante: mismo formato que el original. */
export function formatearNumeroChileno(n: number, decimales: number): string {
  return n.toLocaleString("es-CL", { minimumFractionDigits: decimales, maximumFractionDigits: decimales, useGrouping: true });
}
