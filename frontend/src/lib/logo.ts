/**
 * Logo de Córpora Agrícola para el encabezado de "Programación diaria" (en
 * pantalla y en las descargas). Busca primero un PNG real en `public/`
 * (`/corpora-agricola-logo.png` — reemplázalo ahí con el archivo oficial) y
 * si no existe cae a la versión SVG recreada (`/corpora-agricola-logo.svg`).
 * Los exports (xlsx/pdf) necesitan bytes raster, así que si el resultado es
 * SVG se rasteriza una vez a PNG vía canvas.
 *
 * Nota: en dev, Vite sirve `index.html` (200, text/html) para cualquier ruta
 * de `public/` que no exista — por eso no alcanza con mirar `res.ok`, hay
 * que confirmar el content-type.
 */
export const LOGO_SRC_PNG = "/corpora-agricola-logo.png";
export const LOGO_SRC_SVG = "/corpora-agricola-logo.svg";

export interface LogoPng {
  dataUrl: string;
  width: number;
  height: number;
}

async function esImagenReal(url: string): Promise<boolean> {
  try {
    const res = await fetch(url);
    if (!res.ok) return false;
    return (res.headers.get("content-type") ?? "").startsWith("image/");
  } catch {
    return false;
  }
}

let urlCache: Promise<string> | null = null;
/** La URL del logo a usar (PNG real si existe, si no el SVG recreado). Para `<img src>`. */
export function logoUrl(): Promise<string> {
  if (!urlCache) {
    urlCache = (async () => ((await esImagenReal(LOGO_SRC_PNG)) ? LOGO_SRC_PNG : LOGO_SRC_SVG))();
  }
  return urlCache;
}

function cargarImagen(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = url;
  });
}

let pngCache: Promise<LogoPng | null> | null = null;
/** PNG del logo (data URL) listo para `exceljs`/`jsPDF`, o null si no hay ninguno disponible. */
export function logoPng(): Promise<LogoPng | null> {
  if (!pngCache) {
    pngCache = (async () => {
      try {
        const url = await logoUrl();
        const img = await cargarImagen(url);
        const w = img.naturalWidth || 400;
        const h = img.naturalHeight || 290;
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        if (!ctx) return null;
        ctx.drawImage(img, 0, 0, w, h);
        return { dataUrl: canvas.toDataURL("image/png"), width: w, height: h };
      } catch {
        return null;
      }
    })();
  }
  return pngCache;
}
