/**
 * Paleta y tipografías. Base agrícola del mockup, ejecutada con más precisión:
 * los números mandan (mono tabular), las etiquetas son mínimas.
 */
export const T = {
  bg: "#EEF1EA",
  bgDeep: "#E4E9DE",
  surface: "#FFFFFF",
  ink: "#132A21",
  inkSoft: "#3C4A41",
  muted: "#6B7A70",
  faint: "#9BA79E",
  line: "#D7DED0",
  lineSoft: "#E6EBE0",

  water: "#1C6E8C",
  waterSoft: "#DCEBF0",
  crop: "#4C7A3D",
  cropSoft: "#E3EEDD",
  soil: "#9C6B30",
  soilSoft: "#F0E7D7",
  alert: "#BB3E1E",
  alertSoft: "#F6E1D9",
} as const;

export type Tone = "ink" | "water" | "crop" | "soil" | "alert" | "muted";

export const FONT_DISPLAY = "'Space Grotesk', 'Space Grotesk Fallback', sans-serif";
export const FONT_SANS = "'Inter', 'Inter Fallback', system-ui, sans-serif";
export const FONT_MONO = "'IBM Plex Mono', ui-monospace, 'SFMono-Regular', monospace";

export const FONT_IMPORT_URL =
  "https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;600;700&family=Inter:wght@400;450;500;600&family=IBM+Plex+Mono:wght@400;500;600&display=swap";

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
    default: // sin_plan
      return { color: T.faint, soft: T.lineSoft };
  }
}
