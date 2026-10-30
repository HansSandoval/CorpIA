import type { CSSProperties, ReactNode } from "react";
import { FONT_DISPLAY, FONT_MONO, FONT_SANS, SOMBRA, T, toneReposicion } from "./tokens";

/* ---------------------------------------------------------------- Section */

export function Section({
  title,
  right,
  children,
  flush = false,
}: {
  title?: string;
  right?: ReactNode;
  children: ReactNode;
  flush?: boolean;
}) {
  return (
    <section
      style={{
        background: T.surface,
        border: `1px solid ${T.line}`,
        borderRadius: 6,
        boxShadow: SOMBRA,
        // dentro de una grilla, que pueda angostarse (su contenido ancho se desplaza por dentro)
        minWidth: 0,
      }}
    >
      {(title || right) && (
        <header
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            padding: "12px 16px",
            borderBottom: `1px solid ${T.lineSoft}`,
            flexWrap: "wrap",
          }}
        >
          {title && (
            <h2
              style={{
                margin: 0,
                fontFamily: FONT_DISPLAY,
                fontSize: 13,
                fontWeight: 700,
                letterSpacing: 0,
                color: T.ink,
              }}
            >
              {title}
            </h2>
          )}
          {right}
        </header>
      )}
      <div className="seccion-cuerpo" style={{ padding: flush ? 0 : 16 }}>{children}</div>
    </section>
  );
}

export function Stack({ children, gap = 14 }: { children: ReactNode; gap?: number }) {
  return <div style={{ display: "flex", flexDirection: "column", gap }}>{children}</div>;
}

/* --------------------------------------------- StatStrip — barra de indicadores */

export function StatStrip({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "stretch",
        background: T.surface,
        border: `1px solid ${T.line}`,
        borderRadius: 6,
        boxShadow: SOMBRA,
        overflow: "hidden",
      }}
    >
      {children}
    </div>
  );
}

export function Stat({
  label,
  value,
  unit,
  accent,
  hint,
}: {
  label: string;
  value: ReactNode;
  unit?: string;
  accent?: string;
  hint?: ReactNode;
}) {
  return (
    <div
      style={{
        flex: "1 1 auto",
        minWidth: 128,
        padding: "11px 16px 12px",
        borderLeft: `2px solid ${accent ?? "transparent"}`,
        boxShadow: `1px 0 0 ${T.lineSoft}`,
      }}
    >
      <div
        style={{
          fontFamily: FONT_MONO,
          fontSize: 9.5,
          fontWeight: 500,
          letterSpacing: 0.6,
          textTransform: "uppercase",
          color: T.muted,
          marginBottom: 5,
        }}
      >
        {label}
      </div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 4 }}>
        <span
          style={{
            fontFamily: FONT_MONO,
            fontSize: 19,
            fontWeight: 600,
            lineHeight: 1.05,
            color: T.ink,
            fontVariantNumeric: "tabular-nums",
          }}
        >
          {value}
        </span>
        {unit && <span style={{ fontFamily: FONT_MONO, fontSize: 10.5, color: T.faint }}>{unit}</span>}
        {hint && (
          <span style={{ fontFamily: FONT_SANS, fontSize: 10.5, color: T.muted, marginLeft: 2 }}>
            {hint}
          </span>
        )}
      </div>
    </div>
  );
}

/* -------------------------------------------------------------- Meter (reposición) */

export function Meter({ pct, width = 128 }: { pct: number; width?: number }) {
  const { color } = toneReposicion(pct);
  const fill = Math.max(0, Math.min(140, pct)) / 140;
  const target = 100 / 140;
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <div
        style={{
          position: "relative",
          width,
          height: 7,
          background: T.bgDeep,
          borderRadius: 1,
          overflow: "hidden",
          flexShrink: 0,
        }}
      >
        <div
          style={{
            position: "absolute",
            inset: 0,
            width: `${fill * 100}%`,
            background: color,
          }}
        />
        <div
          style={{
            position: "absolute",
            top: -1,
            bottom: -1,
            left: `${target * 100}%`,
            width: 1.5,
            background: T.ink,
            opacity: 0.55,
          }}
        />
      </div>
      <span
        style={{
          fontFamily: FONT_MONO,
          fontSize: 12,
          fontWeight: 500,
          color,
          fontVariantNumeric: "tabular-nums",
          width: 36,
          textAlign: "right",
        }}
      >
        {pct > 0 ? `${Math.round(pct)}%` : "—"}
      </span>
    </div>
  );
}

/* ------------------------------------------------------------- inline number cell */

export const cellInput: CSSProperties = {
  width: "100%",
  border: "none",
  outline: "none",
  background: "transparent",
  textAlign: "center",
  fontFamily: FONT_MONO,
  fontSize: 12.5,
  color: T.ink,
  padding: "7px 2px",
  fontVariantNumeric: "tabular-nums",
  MozAppearance: "textfield" as const,
};

/* ---------------------------------------------------------------------- chips */

export function Chip({
  children,
  tone = "muted",
}: {
  children: ReactNode;
  tone?: "muted" | "crop" | "alert" | "water" | "soil";
}) {
  const map = {
    muted: { bg: T.lineSoft, fg: T.muted },
    crop: { bg: T.cropSoft, fg: T.crop },
    alert: { bg: T.alertSoft, fg: T.alert },
    water: { bg: T.waterSoft, fg: T.water },
    soil: { bg: T.soilSoft, fg: T.soil },
  }[tone];
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        background: map.bg,
        color: map.fg,
        fontFamily: FONT_MONO,
        fontSize: 10.5,
        fontWeight: 500,
        letterSpacing: 0.3,
        padding: "2px 7px",
        borderRadius: 2,
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </span>
  );
}

/** Código de bloque con la orientación (O/P) atenuada, para que la O no se lea 0. */
export function CodigoBloque({ codigo, size = 12 }: { codigo: string; size?: number }) {
  // Solo los códigos de huerto (6001P, 7502O) llevan orientación al final; "Proyecto(B1)" va entero.
  const conOrientacion = /\d[OP]$/i.test(codigo);
  const base = conOrientacion ? codigo.slice(0, -1) : codigo;
  const orient = conOrientacion ? codigo.slice(-1) : "";
  return (
    <span style={{ fontFamily: FONT_MONO, fontSize: size, fontWeight: 500, letterSpacing: 0.3 }}>
      <span style={{ color: T.ink }}>{base}</span>
      <span style={{ color: T.faint }}>{orient}</span>
    </span>
  );
}

export function GhostButton({
  children,
  onClick,
  disabled,
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className="btn-ghost"
      style={{
        fontFamily: FONT_MONO,
        fontSize: 11,
        fontWeight: 500,
        letterSpacing: 0.3,
        color: disabled ? T.faint : T.inkSoft,
        background: T.surface,
        border: `1px solid ${T.line}`,
        borderRadius: 3,
        padding: "5px 10px",
        cursor: disabled ? "default" : "pointer",
      }}
    >
      {children}
    </button>
  );
}
