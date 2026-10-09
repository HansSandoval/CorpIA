/**
 * Logo oficial de Córpora Agrícola (`public/corpora-agricola-logo.png`, fondo
 * blanco, 640×240). Se usa en el login, el menú lateral y la programación
 * diaria (en pantalla y en las descargas xlsx/pdf). El correo del resumen usa
 * su propia copia en `backend/assets/logo-corpora.png`.
 */
export const LOGO_SRC = "/corpora-agricola-logo.png";

export interface LogoPng {
  dataUrl: string;
  width: number;
  height: number;
}

/** La URL del logo para `<img src>` (asíncrona por compatibilidad con quien ya la usa). */
export function logoUrl(): Promise<string> {
  return Promise.resolve(LOGO_SRC);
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
/** PNG del logo (data URL) listo para `exceljs`/`jsPDF`, o null si no se pudo cargar. */
export function logoPng(): Promise<LogoPng | null> {
  if (!pngCache) {
    pngCache = (async () => {
      try {
        const img = await cargarImagen(LOGO_SRC);
        const w = img.naturalWidth || 640;
        const h = img.naturalHeight || 240;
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
