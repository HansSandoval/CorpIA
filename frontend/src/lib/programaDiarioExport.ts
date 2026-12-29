/**
 * Datos compartidos entre los dos exportadores de programación diaria (xlsx
 * y pdf) — mismo cálculo de sectores usados, bloque por celda y total L/s
 * por turno, para que ambos formatos salgan siempre idénticos.
 */
import type { Bloque } from "@/api";
import { SECTORES } from "@/modules/planificacion/planUtils";

export interface TurnoExport {
  /** Día calendario del turno (ISO): el riego puede seguir en la madrugada del siguiente. */
  dia: string;
  horaInicio: string;
  bloques: string[]; // códigos
}

export interface FilaExport {
  /** Día que parte en esta fila, para rotularlo (null = sigue el mismo). */
  cambioDia: string | null;
  horaInicio: string;
  porSector: (string | null)[]; // mismo orden que `sectoresUsados`
  totalLs: number;
}

export function prepararExport(fecha: string, turnos: TurnoExport[], bloques: Bloque[]) {
  const porCodigo = new Map(bloques.map((b) => [b.codigo, b]));
  const sectoresUsados = SECTORES.filter((s) => bloques.some((b) => b.sector === s));
  const filas: FilaExport[] = turnos.map((t, i) => {
    let total = 0;
    const porSector = sectoresUsados.map((s) => {
      const codigo = t.bloques.find((c) => porCodigo.get(c)?.sector === s) ?? null;
      if (codigo) total += porCodigo.get(codigo)?.caudalLs ?? 0;
      return codigo;
    });
    const cambioDia = t.dia !== (turnos[i - 1]?.dia ?? fecha) ? t.dia : null;
    return { cambioDia, horaInicio: t.horaInicio, porSector, totalLs: Math.round(total * 10) / 10 };
  });
  return { sectoresUsados, filas };
}

// Colores del formato de origen (hoja "PROGRAMA DIARIO"): franja verde
// alternada, nota en rojo negrita.
export const VERDE_BANDA = "B6D7A8";
export const ROJO_NOTA = "CC0000";
