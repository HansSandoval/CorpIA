/** Piezas compartidas de la hoja Turnos: estilos de tabla, celdas editables y el marco de los paneles. */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { X } from "lucide-react";
import { FONT_DISPLAY, FONT_MONO, T, VELO } from "@/design/tokens";
import { descartarCambios } from "@/lib/descartarCambios";

export const th: CSSProperties = {
  fontFamily: FONT_MONO,
  fontSize: 10,
  fontWeight: 500,
  color: T.muted,
  padding: "5px 6px",
  borderBottom: `1px solid ${T.line}`,
  whiteSpace: "nowrap",
  background: T.surface,
  textAlign: "center",
};

export const td: CSSProperties = {
  fontFamily: FONT_MONO,
  fontSize: 11,
  color: T.inkSoft,
  padding: 0,
  borderBottom: `1px solid ${T.lineSoft}`,
  fontVariantNumeric: "tabular-nums",
  whiteSpace: "nowrap",
  textAlign: "center",
  height: 24,
};

export const pesos = (n: number) => Math.round(n).toLocaleString("es-CL");
export const num = (n: number | null | undefined) => (n == null ? "" : String(Math.round(n * 100) / 100).replace(".", ","));
export const leerNum = (s: string): number | null => {
  const t = s.trim().replace(/\./g, "").replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};
/** Igual que `leerNum` pero sin quitar puntos (para decimales escritos con punto). */
export const leerDecimal = (s: string): number | null => {
  const t = s.trim().replace(",", ".");
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};

/**
 * Celda numérica que se edita en el lugar. Muestra `texto`; al entrar muestra
 * el valor crudo. `alConfirmar` recibe el texto escrito ("" = borrar).
 */
export function CeldaEditable({
  texto,
  crudo,
  manual,
  alConfirmar,
  alRevertir,
  ancho,
  alinear = "center",
  soloLectura,
  titulo,
  fondo,
  negrita,
  sugerido,
}: {
  texto: string;
  crudo: string;
  manual: boolean;
  alConfirmar: (escrito: string) => void;
  alRevertir?: () => void;
  ancho: number;
  alinear?: "center" | "right" | "left";
  soloLectura?: boolean;
  titulo?: string;
  fondo?: string;
  negrita?: boolean;
  /** Valor tenue que se muestra cuando la celda está vacía (no cuenta). */
  sugerido?: string;
}) {
  const [editando, setEditando] = useState(false);
  const [valor, setValor] = useState(crudo);
  useEffect(() => {
    if (!editando) setValor(crudo);
  }, [crudo, editando]);
  const estilo: CSSProperties = {
    width: ancho,
    height: 24,
    boxSizing: "border-box",
    border: "none",
    outline: editando ? `1.5px solid ${T.navy}` : "none",
    outlineOffset: -1.5,
    background: fondo ?? "transparent",
    fontFamily: FONT_MONO,
    fontSize: 11,
    fontWeight: negrita ? 600 : 400,
    fontVariantNumeric: "tabular-nums",
    textAlign: alinear,
    padding: alinear === "center" ? 0 : "0 6px",
    color: manual ? T.soil : T.ink,
    textDecoration: manual ? "underline dotted" : "none",
    textUnderlineOffset: 3,
    cursor: soloLectura ? "default" : "text",
  };
  return (
    <input
      value={editando ? valor : texto}
      placeholder={sugerido}
      readOnly={soloLectura}
      title={[titulo, manual && !soloLectura ? "puesto a mano · clic derecho: volver a lo automático" : ""].filter(Boolean).join("\n") || undefined}
      onFocus={(e) => {
        if (soloLectura) return;
        setEditando(true);
        setValor(crudo);
        requestAnimationFrame(() => e.target.select());
      }}
      onChange={(e) => setValor(e.target.value)}
      onBlur={() => {
        if (!editando) return;
        setEditando(false);
        if (valor !== crudo) alConfirmar(valor);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        if (e.key === "Escape") {
          setValor(crudo);
          setEditando(false);
          (e.target as HTMLInputElement).blur();
        }
      }}
      onContextMenu={(e) => {
        if (!manual || soloLectura || !alRevertir) return;
        e.preventDefault();
        alRevertir();
      }}
      style={estilo}
    />
  );
}

export function Panel({
  titulo,
  ancho = 980,
  sucio = false,
  alCerrar,
  children,
  pie,
}: {
  titulo: string;
  ancho?: number;
  /** Hay cambios sin guardar: se pregunta antes de cerrar. */
  sucio?: boolean;
  alCerrar: () => void;
  children: ReactNode;
  pie?: ReactNode;
}) {
  const cerrar = () => descartarCambios(sucio) && alCerrar();
  const cerrarRef = useRef(cerrar);
  cerrarRef.current = cerrar;
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      // Lo que se está escribiendo recién cuenta como cambio al salir del campo.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      window.setTimeout(() => cerrarRef.current(), 0);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
  return (
    <div
      onClick={cerrar}
      style={{ position: "fixed", inset: 0, background: VELO, display: "grid", placeItems: "center", zIndex: 60, padding: 16 }}
    >
      <div
        role="dialog"
        aria-label={titulo}
        onClick={(e) => e.stopPropagation()}
        style={{
          background: T.surface,
          border: `1px solid ${T.line}`,
          borderRadius: 6,
          width: `min(${ancho}px, calc(100vw - 32px))`,
          boxSizing: "border-box",
          maxHeight: "90vh",
          display: "flex",
          flexDirection: "column",
          boxShadow: "0 20px 50px rgba(21,33,63,0.25)",
        }}
      >
        <header
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "12px 16px",
            borderBottom: `1px solid ${T.lineSoft}`,
          }}
        >
          <div style={{ fontFamily: FONT_DISPLAY, fontSize: 14, fontWeight: 700, color: T.ink }}>{titulo}</div>
          <button onClick={cerrar} aria-label="Cerrar" style={{ border: "none", background: "none", cursor: "pointer", color: T.muted }}>
            <X size={18} />
          </button>
        </header>
        <div style={{ overflow: "auto", padding: 16 }}>{children}</div>
        {pie && <footer style={{ padding: "10px 16px", borderTop: `1px solid ${T.lineSoft}`, display: "flex", gap: 8, justifyContent: "flex-end" }}>{pie}</footer>}
      </div>
    </div>
  );
}

export const campoTexto: CSSProperties = {
  fontFamily: FONT_MONO,
  fontSize: 11.5,
  color: T.ink,
  background: T.surface,
  border: `1px solid ${T.line}`,
  borderRadius: 3,
  padding: "4px 6px",
  boxSizing: "border-box",
};

export function Boton({
  children,
  onClick,
  tono = "normal",
  disabled,
  ayuda,
}: {
  children: ReactNode;
  onClick?: () => void;
  tono?: "normal" | "principal" | "peligro";
  disabled?: boolean;
  ayuda?: string;
}) {
  const c = tono === "principal" ? { b: T.navy, bg: T.navy, fg: "#fff" } : tono === "peligro" ? { b: T.alert, bg: T.surface, fg: T.alert } : { b: T.line, bg: T.surface, fg: T.inkSoft };
  return (
    <button
      data-ayuda={ayuda}
      onClick={onClick}
      disabled={disabled}
      style={{
        fontFamily: FONT_MONO,
        fontSize: 11,
        padding: "5px 11px",
        borderRadius: 3,
        border: `1px solid ${c.b}`,
        background: disabled ? T.lineSoft : c.bg,
        color: disabled ? T.faint : c.fg,
        cursor: disabled ? "default" : "pointer",
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </button>
  );
}
