/**
 * Editor del ETo histórico: valores por mes y año, y qué años entran al
 * promedio. El promedio es derivado — se recalcula al vuelo. Ver
 * PLANIFICACION_DISEÑO.md §4.2.
 */
import { useMemo, useState } from "react";
import { X } from "lucide-react";
import { FONT_DISPLAY, FONT_MONO, FONT_SANS, T } from "@/design/tokens";
import { GhostButton } from "@/design/primitives";
import { api, type EtoHistorico } from "@/api";
import { NOM_MES } from "@/lib/semana";
import { useCampo } from "@/context/CampoProvider";
import { descartarCambios } from "@/lib/descartarCambios";

const ORDEN = [5, 6, 7, 8, 9, 10, 11, 12, 1, 2, 3, 4]; // temporada mayo→abril

export function EtoHistoricoModal({
  campoId,
  inicial,
  onCerrar,
  onGuardado,
}: {
  campoId: string;
  inicial: EtoHistorico;
  onCerrar: () => void;
  onGuardado: (e: EtoHistorico) => void;
}) {
  const { soloLectura } = useCampo();
  const [valores, setValores] = useState<Record<string, number | null>>({});
  const [anios, setAnios] = useState<number[]>(inicial.aniosPromedio);
  const [guardando, setGuardando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const valorDe = (mesNum: number, anio: number): number | null => {
    const k = `${anio}-${String(mesNum).padStart(2, "0")}`;
    if (k in valores) return valores[k];
    return inicial.meses.find((m) => m.mesNum === mesNum)?.porAnio[String(anio)] ?? null;
  };

  const setValor = (mesNum: number, anio: number, v: number | null) =>
    setValores((prev) => ({ ...prev, [`${anio}-${String(mesNum).padStart(2, "0")}`]: v }));

  // promedio derivado en vivo
  const promedio = useMemo(() => {
    const out: Record<number, number | null> = {};
    for (const mesNum of ORDEN) {
      const vs = anios
        .map((a) => valorDe(mesNum, a))
        .filter((v): v is number => v != null);
      out[mesNum] = vs.length ? Math.round((vs.reduce((s, v) => s + v, 0) / vs.length) * 10) / 10 : null;
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [anios, valores]);

  const toggleAnio = (a: number) =>
    setAnios((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a].sort((x, y) => x - y)));

  const sucio = !soloLectura && (Object.keys(valores).length > 0 || anios.join() !== inicial.aniosPromedio.join());
  const cerrar = () => descartarCambios(sucio) && onCerrar();

  const guardar = async () => {
    if (soloLectura) return;
    setGuardando(true);
    setError(null);
    try {
      const cambios = Object.entries(valores).map(([k, v]) => {
        const [anio, mes] = k.split("-").map(Number);
        return { mes, anio, eto: v };
      });
      const res = await api.guardarEtoHistorico(campoId, {
        valores: cambios.length ? cambios : undefined,
        aniosPromedio: anios,
      });
      onGuardado(res);
      onCerrar();
    } catch {
      setError("No se pudo guardar — reintenta.");
    } finally {
      setGuardando(false);
    }
  };

  return (
    <div
      onClick={cerrar}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(21,33,63,0.35)",
        display: "grid",
        placeItems: "center",
        zIndex: 50,
        padding: 20,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: T.surface,
          border: `1px solid ${T.line}`,
          borderRadius: 6,
          width: "min(760px, 100%)",
          maxHeight: "90vh",
          overflow: "auto",
          boxShadow: "0 20px 50px rgba(21,33,63,0.25)",
        }}
      >
        <header
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "14px 18px",
            borderBottom: `1px solid ${T.lineSoft}`,
          }}
        >
          <div>
            <div style={{ fontFamily: FONT_DISPLAY, fontSize: 14, fontWeight: 600, color: T.ink }}>
              ETo histórico
            </div>
            <div style={{ fontFamily: FONT_MONO, fontSize: 10.5, color: T.muted, marginTop: 2 }}>
              mm por mes · marca los años que entran al promedio
            </div>
          </div>
          <button
            onClick={cerrar}
            aria-label="Cerrar"
            style={{ border: "none", background: "none", cursor: "pointer", color: T.muted }}
          >
            <X size={18} />
          </button>
        </header>

        <div style={{ overflowX: "auto", padding: "6px 18px 0" }}>
          <table style={{ borderCollapse: "collapse", width: "100%" }}>
            <thead>
              <tr>
                <th style={thEto("left")}>Mes</th>
                {inicial.anios.map((a) => (
                  <th key={a} style={thEto("center")}>
                    <label style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3, cursor: "pointer" }}>
                      <span>{a}</span>
                      <input
                        type="checkbox"
                        checked={anios.includes(a)}
                        onChange={() => toggleAnio(a)}
                      />
                    </label>
                  </th>
                ))}
                <th style={{ ...thEto("right"), color: T.crop }}>promedio</th>
              </tr>
            </thead>
            <tbody>
              {ORDEN.map((mesNum) => (
                <tr key={mesNum}>
                  <td style={tdEto("left", T.ink)}>{NOM_MES[mesNum - 1]}</td>
                  {inicial.anios.map((a) => (
                    <td key={a} style={tdEto("center", T.inkSoft)}>
                      <input
                        type="number"
                        step={0.1}
                        value={valorDe(mesNum, a) ?? ""}
                        onChange={(e) => {
                          const v = e.target.value.trim();
                          setValor(mesNum, a, v === "" ? null : Number(v.replace(",", ".")));
                        }}
                        style={{
                          width: 52,
                          border: `1px solid ${T.lineSoft}`,
                          borderRadius: 2,
                          background: anios.includes(a) ? T.surface : T.bg,
                          textAlign: "center",
                          fontFamily: FONT_MONO,
                          fontSize: 11.5,
                          color: T.ink,
                          padding: "3px 2px",
                        }}
                      />
                    </td>
                  ))}
                  <td style={{ ...tdEto("right", T.crop), fontWeight: 600 }}>
                    {promedio[mesNum] != null ? promedio[mesNum]!.toFixed(1) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <footer
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-end",
            gap: 8,
            padding: "14px 18px",
            borderTop: `1px solid ${T.lineSoft}`,
            marginTop: 8,
          }}
        >
          {error && (
            <span style={{ fontFamily: FONT_SANS, fontSize: 11, color: T.alert, marginRight: "auto" }}>{error}</span>
          )}
          <GhostButton onClick={cerrar}>{soloLectura ? "cerrar" : "cancelar"}</GhostButton>
          {!soloLectura && <button
            onClick={guardar}
            disabled={guardando}
            style={{
              fontFamily: FONT_MONO,
              fontSize: 11,
              fontWeight: 600,
              color: "#fff",
              background: T.crop,
              border: "none",
              borderRadius: 3,
              padding: "6px 14px",
              cursor: guardando ? "default" : "pointer",
            }}
          >
            {guardando ? "guardando…" : "guardar"}
          </button>}
        </footer>
        <div style={{ padding: "0 18px 16px", fontFamily: FONT_SANS, fontSize: 11, color: T.muted }}>
          El promedio alimenta la demanda de ETo del plan automático y la meta de reposición.
        </div>
      </div>
    </div>
  );
}

function thEto(align: "left" | "right" | "center"): React.CSSProperties {
  return {
    fontFamily: FONT_MONO,
    fontSize: 10,
    fontWeight: 500,
    letterSpacing: 0.3,
    textTransform: "uppercase",
    color: T.muted,
    textAlign: align,
    padding: "7px 8px",
    borderBottom: `1px solid ${T.lineSoft}`,
    position: "sticky",
    top: 0,
    background: T.surface,
  };
}
function tdEto(align: "left" | "right" | "center", color: string): React.CSSProperties {
  return {
    fontFamily: align === "left" ? FONT_SANS : FONT_MONO,
    fontSize: 12,
    color,
    textAlign: align,
    padding: "4px 8px",
    borderBottom: `1px solid ${T.lineSoft}`,
    fontVariantNumeric: "tabular-nums",
  };
}
