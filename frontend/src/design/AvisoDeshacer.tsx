import { useEffect, useRef } from "react";
import { Undo2, X } from "lucide-react";
import { FONT_SANS, T } from "./tokens";

const VISIBLE_MS = 20_000;

/** Aviso abajo de la pantalla tras un cambio grande, con el botón para volver atrás. Se va solo. */
export function AvisoDeshacer({ texto, deshacer, cerrar }: { texto: string; deshacer: () => void; cerrar: () => void }) {
  const cerrarRef = useRef(cerrar);
  cerrarRef.current = cerrar;
  useEffect(() => {
    const t = window.setTimeout(() => cerrarRef.current(), VISIBLE_MS);
    return () => window.clearTimeout(t);
  }, [texto]);
  return (
    <div
      role="status"
      style={{
        position: "fixed",
        left: "50%",
        bottom: 24,
        transform: "translateX(-50%)",
        zIndex: 43,
        display: "flex",
        alignItems: "center",
        gap: 6,
        maxWidth: "calc(100vw - 24px)",
        background: T.navy,
        color: "#fff",
        fontFamily: FONT_SANS,
        fontSize: 13,
        borderRadius: 6,
        padding: "5px 6px 5px 16px",
        boxShadow: "0 10px 28px rgba(21,33,63,0.35)",
      }}
    >
      <span style={{ minWidth: 0 }}>{texto}</span>
      <button
        onClick={deshacer}
        style={{ display: "inline-flex", alignItems: "center", gap: 6, minHeight: 36, marginLeft: 8, fontFamily: FONT_SANS, fontSize: 13, fontWeight: 600, color: "#fff", background: "rgba(255,255,255,0.16)", border: "none", borderRadius: 4, padding: "0 12px", cursor: "pointer" }}
      >
        <Undo2 size={14} /> Deshacer
      </button>
      <button onClick={cerrar} aria-label="Cerrar" style={{ display: "grid", placeItems: "center", width: 36, height: 36, color: "#fff", background: "none", border: "none", cursor: "pointer" }}>
        <X size={15} />
      </button>
    </div>
  );
}
