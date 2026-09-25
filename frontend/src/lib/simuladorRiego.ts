// GENERADO desde backend/src/riego/simulador.logic.ts por scripts/portar-logica-backend.cjs — no editar acá.
/**
 * Riego simulado — puro y determinista. Mientras no llegan datos reales del
 * controlador (ICC PRO), completa los días con plan que ya pasaron con un
 * riego verosímil: la mayoría dentro de ±6%, algunos bloques con tendencia a
 * quedar cortos o pasarse, y unos pocos días sin regar. Mismo bloque + misma
 * fecha + mismo plan = mismo resultado (la pantalla, el correo y el PDF
 * cuadran entre sí y no cambian al recargar).
 *
 * Nunca se escribe en la base: se agrega al vuelo en la comparación y cada
 * celda queda marcada con fuente `simulado`. Dónde se aplica lo decide
 * `SimuladorRiegoService` + `RiegoService.comparacionBase` (solo días ya
 * cerrados en que el campo no tiene ningún registro real; nunca sobre datos
 * reales; se apaga con `RIEGO_SIMULADO=false` o al activar el ICC).
 *
 * Port en `frontend/src/lib/simuladorRiego.ts` (modo mock) — misma lógica.
 */

/** Hash FNV-1a de 32 bits → [0, 1). */
export function azar(semilla: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < semilla.length; i++) {
    h ^= semilla.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) / 0x100000000;
}

/** Sesgo propio del bloque: la mayoría riega bien, unos pocos quedan sistemáticamente cortos o se pasan. */
export function sesgoBloque(bloqueId: string): number {
  const u = azar(`sesgo|${bloqueId}`);
  if (u < 0.12) return -0.11; // válvula/emisores con problemas: queda corto
  if (u < 0.2) return 0.1; // se pasa (presión alta, cierre tardío)
  return 0;
}

/** Horas regadas simuladas para un día con `plan` horas (0 = no se regó). */
export function simularHoras(bloqueId: string, fecha: string, plan: number): number {
  if (plan <= 0) return 0;
  const u = azar(`dia|${bloqueId}|${fecha}`);
  if (u < 0.035) return 0; // día sin regar (corte, falla, lluvia)
  // Ruido aproximadamente normal (suma de 3 uniformes), σ ≈ 3,5 %.
  const ruido = (azar(`r1|${bloqueId}|${fecha}`) + azar(`r2|${bloqueId}|${fecha}`) + azar(`r3|${bloqueId}|${fecha}`) - 1.5) * 0.07;
  const factor = Math.max(0.3, 1 + sesgoBloque(bloqueId) + ruido);
  return Math.round(plan * factor * 10) / 10;
}
