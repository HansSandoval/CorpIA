/**
 * Paleta y tipografías de marca Córpora Agrícola: azul marino del logo como
 * color institucional, verde del logo como color de cultivo/ok. Los números
 * mandan (mono tabular), las etiquetas son mínimas.
 */
export const T = {
  bg: "#EEF1F6",
  bgDeep: "#E2E7F0",
  surface: "#FFFFFF",
  ink: "#15213F",
  inkSoft: "#3B4763",
  muted: "#66728A",
  faint: "#9CA5B7",
  line: "#D6DDE8",
  lineSoft: "#E7ECF3",

  /** Marca (logo). */
  navy: "#22397A",
  navyDeep: "#172A5E",
  navySoft: "#E6EBF6",
  brandGreen: "#2E7A47",

  water: "#1D6FA5",
  waterSoft: "#DDEAF4",
  crop: "#2E7A47",
  cropSoft: "#E0EFE5",
  soil: "#A06A22",
  soilSoft: "#F3E8D6",
  alert: "#BB3E1E",
  alertSoft: "#F6E1D9",
} as const;

export type Tone = "ink" | "water" | "crop" | "soil" | "alert" | "muted";

/** Sombra de superficies (tarjetas, secciones). */
export const SOMBRA = "0 1px 2px rgba(21,33,63,0.05), 0 1px 1px rgba(21,33,63,0.03)";
/** Velo de fondo de los modales. */
export const VELO = "rgba(21,33,63,0.42)";

export const FONT_DISPLAY = "'Montserrat', 'Montserrat Fallback', sans-serif";
export const FONT_SANS = "'IBM Plex Sans', system-ui, sans-serif";
export const FONT_MONO = "'IBM Plex Mono', ui-monospace, 'SFMono-Regular', monospace";

export const FONT_IMPORT_URL =
  "https://fonts.googleapis.com/css2?family=Montserrat:wght@600;700;800&family=IBM+Plex+Sans:wght@400;500;600&family=IBM+Plex+Mono:wght@400;500;600&display=swap";

/** Color de estado según % de reposición (100 = meta). */
export function toneReposicion(pct: number): { color: string; soft: string } {
  if (pct <= 0) return { color: T.faint, soft: T.lineSoft };
  if (pct < 88) return { color: T.alert, soft: T.alertSoft };
  if (pct > 118) return { color: T.water, soft: T.waterSoft };
  return { color: T.crop, soft: T.cropSoft };
}

/** Color de estado de la comparación plan vs. riego real — ver `EstadoCumplimiento`. */
export function toneComparacion(estado: string): { color: string; soft: string } {
  switch (estado) {
    case "ok":
      return { color: T.crop, soft: T.cropSoft };
    case "no_regado":
      return { color: T.alert, soft: T.alertSoft };
    case "bajo":
      return { color: T.soil, soft: T.soilSoft };
    case "sobre":
      return { color: T.water, soft: T.waterSoft };
    case "pendiente":
      return { color: T.navy, soft: T.navySoft };
    default: // sin_plan
      return { color: T.faint, soft: T.lineSoft };
  }
}
