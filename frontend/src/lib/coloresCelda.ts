/** Los 4 colores de anotación de celda. El significado se lo da el usuario. */
import type { ColorCelda } from "@/api";

export const COLORES_CELDA: ColorCelda[] = ["rojo", "amarillo", "azul", "verde"];

export const COLOR_CELDA: Record<ColorCelda, { bg: string; borde: string; punto: string }> = {
  rojo: { bg: "#F4DED5", borde: "#BB3E1E", punto: "#BB3E1E" },
  amarillo: { bg: "#F3E9C9", borde: "#A9791B", punto: "#A9791B" },
  azul: { bg: "#D8E8EF", borde: "#1C6E8C", punto: "#1C6E8C" },
  verde: { bg: "#DEEBD6", borde: "#4C7A3D", punto: "#4C7A3D" },
};
