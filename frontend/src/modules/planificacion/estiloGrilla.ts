/**
 * Estilo de la planilla: medidas de la grilla y color de las celdas de riego.
 * Solo dibujo — no sabe de planes ni de guardado. Sin dependencias, para
 * poder probarlo con `node --test` (ver `estiloGrilla.test.ts`).
 */

export interface MedidasGrilla {
  colBloque: number;
  colDia: number;
  colRep: number;
  altoFila: number;
  /** Aire entre el borde de la celda y su relleno de color. */
  margenCelda: number;
  radioCelda: number;
  fuenteCelda: number;
  barraRep: number;
}

export const MEDIDAS: MedidasGrilla = {
  colBloque: 124,
  colDia: 52,
  colRep: 216,
  altoFila: 34,
  margenCelda: 3,
  radioCelda: 5,
  fuenteCelda: 13,
  barraRep: 56,
};

/**
 * En el teléfono: la columna fija del bloque y la de reposición más angostas
 * (para que quepan más días a la vista) y filas más altas (para el dedo).
 */
export const MEDIDAS_MOVIL: MedidasGrilla = {
  colBloque: 84,
  colDia: 48,
  colRep: 196,
  altoFila: 40,
  margenCelda: 3,
  radioCelda: 5,
  fuenteCelda: 14,
  barraRep: 44,
};

const AGUA: [number, number, number] = [29, 111, 165]; // T.water
const BLANCO: [number, number, number] = [255, 255, 255];
export const TINTA_SOBRE_AGUA = "#0B2E48";
export const FONDO_LARGO = "#A06A22"; // T.soil
export const FONDO_LARGO_VACIO = "#F3E8D6"; // T.soilSoft
/** Tope de horas para la escala de color: de ahí en adelante, mismo tono. */
export const HORAS_TOPE = 6;

function mezclar(a: [number, number, number], b: [number, number, number], t: number): string {
  const c = a.map((x, i) => Math.round(x + (b[i] - x) * t));
  return `#${c.map((x) => x.toString(16).padStart(2, "0")).join("")}`;
}

/** Cuánto azul lleva la celda (0-1): más horas, más intenso; los días ya pasados, más apagados. */
export function intensidadRiego(horas: number, pasado: boolean): number {
  const base = 0.12 + (Math.min(Math.max(horas, 0), HORAS_TOPE) / HORAS_TOPE) * 0.48;
  return pasado ? base * 0.55 : base;
}

export interface TonoCelda {
  /** Relleno opaco de la celda; `null` = celda sin riego, queda en blanco. */
  fondo: string | null;
  texto: string;
  /** Contorno de la celda: lo escrito a mano, o un riego largo sin horas. */
  contorno: string | null;
}

/**
 * Color de una celda de horas:
 *  - con horas: azul, más intenso a más horas (opaco, para que no se mezcle
 *    con el color de anotación que va por detrás);
 *  - escrita a mano: además lleva contorno azul; la del automático, no;
 *  - día de riego largo: café.
 */
export function tonoCelda(p: {
  horas: number | null;
  pasado: boolean;
  manual: boolean;
  largo: boolean;
}): TonoCelda {
  const conHoras = p.horas != null && p.horas > 0;
  if (p.largo) {
    return conHoras
      ? { fondo: FONDO_LARGO, texto: "#FFFFFF", contorno: null }
      : { fondo: FONDO_LARGO_VACIO, texto: FONDO_LARGO, contorno: FONDO_LARGO };
  }
  if (!conHoras) return { fondo: null, texto: TINTA_SOBRE_AGUA, contorno: null };
  return {
    fondo: mezclar(BLANCO, AGUA, intensidadRiego(p.horas as number, p.pasado)),
    texto: TINTA_SOBRE_AGUA,
    contorno: p.manual ? "#1D6FA5" : null,
  };
}

/** Zona meta de la barra de reposición — mismos cortes que `toneReposicion`. */
export const META_REPOSICION = { desde: 88, hasta: 118, tope: 140 };
