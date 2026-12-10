import { FONT_MONO, T } from "@/design/tokens";

/** Una descarga que falla no puede quedar en silencio: el usuario cree que no hizo clic. */
export function avisarFalloDescarga(e: unknown) {
  console.error(e);
  window.alert("No se pudo generar el archivo. Recarga la página e inténtalo de nuevo.");
}

let quitarAnterior: (() => void) | null = null;

/**
 * Confirma una descarga con un aviso breve abajo de la pantalla (el del navegador pasa
 * inadvertido, sobre todo en el teléfono). Se va solo; uno nuevo reemplaza al anterior.
 */
export function avisarDescarga(nombre: string) {
  if (typeof document === "undefined") return;
  quitarAnterior?.();
  const el = document.createElement("div");
  el.setAttribute("role", "status");
  el.textContent = `Descargado · ${nombre}`;
  Object.assign(el.style, {
    position: "fixed",
    left: "50%",
    bottom: "24px",
    transform: "translateX(-50%)",
    zIndex: "1000",
    maxWidth: "calc(100vw - 32px)",
    overflow: "hidden",
    textOverflow: "ellipsis",
    whiteSpace: "nowrap",
    fontFamily: FONT_MONO,
    fontSize: "11.5px",
    color: "#fff",
    background: T.navy,
    borderRadius: "4px",
    padding: "8px 14px",
    boxShadow: "0 4px 14px rgba(21,33,63,0.25)",
    transition: "opacity 200ms",
    opacity: "0",
  } satisfies Partial<CSSStyleDeclaration>);
  document.body.appendChild(el);
  requestAnimationFrame(() => (el.style.opacity = "1"));
  let hecho = false;
  const quitar = () => {
    if (hecho) return;
    hecho = true;
    el.style.opacity = "0";
    setTimeout(() => el.remove(), 220);
    if (quitarAnterior === quitar) quitarAnterior = null;
  };
  quitarAnterior = quitar;
  setTimeout(quitar, 2800);
}
