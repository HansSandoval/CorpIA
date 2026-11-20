/**
 * Cálculo de reposición semanal.
 *
 *   horas_total    = suma de horas de los 7 días del bloque
 *   mm_riego       = horas_total × pp_sistema (mm/h del emisor del bloque)
 *   mm_lluvia      = lluvia total de la semana (cae sobre todos los bloques)
 *   mm_recuperados = mm_riego + mm_lluvia
 *   demanda        = promedio(ET0 de los 7 días) × 7
 *   reposicion_%   = mm_recuperados × 100 / demanda
 *
 * [v4] La lluvia cuenta como reposición: es agua que llegó al suelo igual que el
 * riego. La demanda es la misma para todos los bloques de la semana; lo que
 * cambia por bloque es `mm_riego`.
 * [v6] El `et0` que se le pasa a `calcularSemana` debe ser el efectivo — real
 * cuando hay dato medido ese día, si no el teórico. Armarlo con `etoEfectivo()`
 * antes de llamar; `calcularSemana` en sí no sabe de la distinción real/teórico.
 * [v7] `mm_riego` usa **horas realmente regadas**, no días × mm_por_riego fijo
 * (criterio "Semana 24" que hanss ya había confirmado — ver
 * TRASPASO-APP-RIEGOS.md §7.3/§8.3). Antes, cambiar una celda de 2h a 4h no
 * movía el %: solo contaba si el día tenía agua o no. `mmPorRiego` sigue en
 * `FilaSemana` como referencia (lo usa el plan automático para decidir cuántos
 * días de riego estándar asignar), pero ya no determina `mmRiego`.
 */
import type { Bloque } from "@/api/types";

export interface FilaSemana {
  bloqueId: string;
  horas: (number | null)[]; // 7
  horasTotal: number;
  diasRegados: number;
  mmPorRiego: number;
  mmRiego: number;
  mmLluvia: number;
  mmRecuperados: number;
  reposicionPct: number;
}

export interface ResumenSemana {
  demanda: number; // mm
  et0Promedio: number;
  lluviaTotal: number;
  diasConLluvia: number;
  bloquesRegados: number;
  horasTotales: number;
  reposicionPromedio: number;
  filas: FilaSemana[];
}

const suma = (xs: (number | null)[]) => xs.reduce<number>((a, x) => a + (x ?? 0), 0);
const prom = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x != null);
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
};

/** ET0 real cuando hay dato medido ese día, si no cae al teórico (histórico). */
export function etoEfectivo(teorico: (number | null)[], real: (number | null)[]): (number | null)[] {
  return teorico.map((v, i) => real[i] ?? v);
}

export function calcularSemana(
  bloques: Bloque[],
  et0: (number | null)[],
  lluvia: (number | null)[],
  horasPorBloque: Record<string, (number | null)[]>,
): ResumenSemana {
  const et0Promedio = prom(et0);
  const demanda = round1(et0Promedio * 7);
  const mmLluvia = round1(suma(lluvia));

  const filas: FilaSemana[] = bloques.map((b) => {
    const horas = horasPorBloque[b.id] ?? new Array(7).fill(null);
    const horasTotal = round2(suma(horas));
    const diasRegados = horas.filter((h) => (h ?? 0) > 0).length;
    const mmPorRiego = b.mmPorRiego;
    const mmRiego = round1(horasTotal * b.ppSistemaMmh);
    const mmRecuperados = round1(mmRiego + mmLluvia);
    const reposicionPct = demanda > 0 ? Math.round((mmRecuperados / demanda) * 100) : 0;
    return {
      bloqueId: b.id,
      horas,
      horasTotal,
      diasRegados,
      mmPorRiego,
      mmRiego,
      mmLluvia,
      mmRecuperados,
      reposicionPct,
    };
  });

  const conAgua = filas.filter((f) => f.mmRecuperados > 0);

  return {
    demanda,
    et0Promedio: round2(et0Promedio),
    lluviaTotal: mmLluvia,
    diasConLluvia: lluvia.filter((x) => (x ?? 0) > 0).length,
    bloquesRegados: filas.filter((f) => f.diasRegados > 0).length,
    horasTotales: round1(filas.reduce((a, f) => a + f.horasTotal, 0)),
    reposicionPromedio: conAgua.length
      ? Math.round(conAgua.reduce((a, f) => a + f.reposicionPct, 0) / conAgua.length)
      : 0,
    filas,
  };
}

function round1(n: number) {
  return Math.round(n * 10) / 10;
}
function round2(n: number) {
  return Math.round(n * 100) / 100;
}
