// GENERADO desde backend/src/resumen/formato.ts por scripts/portar-logica-backend.cjs — no editar acá.
/** Formato de números para textos del resumen (es-CL). Mismo archivo en `frontend/src/lib/formatoResumen.ts`. */
import type { Semaforo, TonoReporte } from "@/api/types";

export const num = (n: number, dec = 0) =>
  n.toLocaleString("es-CL", { minimumFractionDigits: dec, maximumFractionDigits: dec });

export const pct = (n: number | null, dec = 0) => (n == null ? "—" : `${num(n, dec)}%`);

/** Con signo explícito: +2,1% / −3,0%. */
export const pctSigno = (n: number | null, dec = 1) =>
  n == null ? "—" : `${n > 0 ? "+" : n < 0 ? "−" : "±"}${num(Math.abs(n), dec)}%`;

export const tonoDe = (s: Semaforo): TonoReporte => (s === "sin_datos" ? "neutro" : s);

/** Tono de una desviación de agua según el margen (±6% ok, hasta 3× margen atención). */
export function tonoDesviacion(desv: number | null, margenPct: number): TonoReporte {
  if (desv == null) return "neutro";
  const a = Math.abs(desv);
  if (a <= margenPct) return "ok";
  return a <= margenPct * 3 ? "atencion" : "critico";
}

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
export const fechaCorta = (iso: string) => `${Number(iso.slice(8, 10))} ${MESES[Number(iso.slice(5, 7)) - 1]}`;
