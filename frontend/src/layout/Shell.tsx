import type { ReactNode } from "react";
import { FONT_DISPLAY, FONT_MONO, T } from "@/design/tokens";
import { useCampo } from "@/context/CampoProvider";
import { useEsMovil } from "@/lib/usePantalla";
import { EntradaPagina } from "@/design/motion/EntradaPagina";

export function Shell({
  titulo,
  right,
  children,
  ancho = "normal",
  entrada = true,
}: {
  titulo: string;
  right?: ReactNode;
  children: ReactNode;
  /** "completo" = sin tope de ancho, para vistas de grilla densa. */
  ancho?: "normal" | "completo";
  /** Aparición suave al abrir la pantalla. Se apaga en la planilla, que es pesada y de trabajo rápido. */
  entrada?: boolean;
}) {
  const { campo, bloques, soloLectura } = useCampo();
  const superficie = bloques.reduce((a, b) => a + (b.superficieHa ?? 0), 0);
  const esMovil = useEsMovil();

  return (
    <main
      style={{
        flex: 1,
        padding: esMovil ? "14px 12px 40px" : "22px 28px 48px",
        maxWidth: ancho === "completo" ? "none" : 1240,
        minWidth: 0,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "space-between",
          gap: 16,
          marginBottom: esMovil ? 12 : 18,
          flexWrap: "wrap",
        }}
      >
        <div>
          <h1
            style={{
              margin: 0,
              fontFamily: FONT_DISPLAY,
              fontSize: esMovil ? 19 : 22,
              fontWeight: 700,
              letterSpacing: -0.2,
              color: T.ink,
            }}
          >
            {titulo}
          </h1>
          <div style={{ fontFamily: FONT_MONO, fontSize: 11, color: T.muted, marginTop: 4 }}>
            {campo?.nombre ?? "—"} · {superficie.toFixed(1)} ha · {bloques.length} bloques
            {soloLectura && <span style={{ color: T.soil }}> · solo lectura</span>}
          </div>
        </div>
        {right}
      </div>
      {entrada ? <EntradaPagina>{children}</EntradaPagina> : children}
    </main>
  );
}
