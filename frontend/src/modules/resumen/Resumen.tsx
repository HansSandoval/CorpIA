import { useMemo, useState } from "react";
import { FONT_MONO, FONT_SANS, T, toneReposicion } from "@/design/tokens";
import { CodigoBloque, Meter, Section, Stack, Stat, StatStrip } from "@/design/primitives";
import { Shell } from "@/layout/Shell";
import { useCampo } from "@/context/CampoProvider";
import { api } from "@/api";
import { useAsync } from "@/lib/useAsync";
import { NOM_MES } from "@/lib/semana";

function fechaCorta(iso: string) {
  const [, m, d] = iso.split("-").map(Number);
  return `${d} ${NOM_MES[m - 1]}`;
}

const th: React.CSSProperties = {
  fontFamily: FONT_MONO,
  fontSize: 10,
  fontWeight: 500,
  letterSpacing: 0.4,
  textTransform: "uppercase",
  color: T.muted,
  textAlign: "right",
  padding: "6px 10px",
  borderBottom: `1px solid ${T.lineSoft}`,
};
const td: React.CSSProperties = {
  fontFamily: FONT_MONO,
  fontSize: 12,
  color: T.inkSoft,
  textAlign: "right",
  padding: "7px 10px",
  borderBottom: `1px solid ${T.lineSoft}`,
  fontVariantNumeric: "tabular-nums",
};

function etiquetaMes(anioMes: string) {
  const [y, m] = anioMes.split("-").map(Number);
  return `${NOM_MES[m - 1]} ${y}`;
}

export function Resumen() {
  const { campoId } = useCampo();
  const resumenQ = useAsync(() => api.resumen(campoId), [campoId]);
  const [verTodos, setVerTodos] = useState(false);
  const r = resumenQ.data;

  const { conRiego, sinRiego, temporada } = useMemo(() => {
    if (!r) return { conRiego: [], sinRiego: [], temporada: [] };
    return {
      conRiego: r.reposicionPorBloque.filter((b) => b.horas > 0).sort((a, b) => a.reposicionPct - b.reposicionPct),
      sinRiego: r.reposicionPorBloque.filter((b) => b.horas === 0),
      temporada: [...r.temporadaPorBloque].sort((a, b) => b.horas - a.horas),
    };
  }, [r]);

  if (!r) {
    return (
      <Shell titulo="Resumen">
        <div style={{ color: T.muted, fontFamily: FONT_SANS }}>Cargando…</div>
      </Shell>
    );
  }

  const rep = r.reposicionMes;

  return (
    <Shell titulo="Resumen">
      <Stack>
        <StatStrip>
          <Stat
            label={`reposición ${etiquetaMes(r.anioMes).split(" ")[0]}`}
            value={rep != null ? rep : "—"}
            unit="%"
            accent={rep != null ? toneReposicion(rep).color : undefined}
          />
          <Stat label="bloques regados" value={r.bloquesConRiego} unit={`/ ${r.bloquesTotal}`} />
          <Stat label="demanda del mes" value={r.demandaMes ?? "—"} unit="mm" />
          <Stat
            label="último riego largo"
            value={r.ultimoRiegoLargo ? fechaCorta(r.ultimoRiegoLargo.fecha) : "—"}
            hint={r.ultimoRiegoLargo ? `hace ${r.ultimoRiegoLargo.diasAtras} días` : undefined}
            accent={r.ultimoRiegoLargo && r.ultimoRiegoLargo.diasAtras > 20 ? T.soil : undefined}
          />
          <Stat label="m³ del mes" value={r.m3Mes != null ? r.m3Mes.toLocaleString("es-CL") : "—"} />
        </StatStrip>

        <Section
          title={`Reposición por bloque — ${etiquetaMes(r.anioMes)}`}
          flush
          right={
            sinRiego.length > 0 && (
              <button
                onClick={() => setVerTodos((v) => !v)}
                style={{
                  fontFamily: FONT_MONO,
                  fontSize: 10.5,
                  color: T.water,
                  background: "none",
                  border: "none",
                  cursor: "pointer",
                }}
              >
                {verTodos ? "ocultar sin riego" : `ver ${sinRiego.length} sin riego`}
              </button>
            )
          }
        >
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={{ ...th, textAlign: "left" }}>Bloque</th>
                <th style={th}>Horas</th>
                <th style={th}>mm aplic.</th>
                <th style={th}>mm meta</th>
                <th style={{ ...th, textAlign: "left", paddingLeft: 14 }}>Reposición</th>
              </tr>
            </thead>
            <tbody>
              {conRiego.map((b) => (
                <tr key={b.bloqueId}>
                  <td style={{ ...td, textAlign: "left" }}><CodigoBloque codigo={b.bloqueId} /></td>
                  <td style={td}>{b.horas}</td>
                  <td style={td}>{b.mmAplicados}</td>
                  <td style={td}>{b.mmMeta.toFixed(0)}</td>
                  <td style={{ ...td, textAlign: "left", paddingLeft: 14 }}>
                    <Meter pct={b.reposicionPct} />
                  </td>
                </tr>
              ))}
              {verTodos &&
                sinRiego.map((b) => (
                  <tr key={b.bloqueId}>
                    <td style={{ ...td, textAlign: "left", color: T.faint }}>{b.bloqueId}</td>
                    <td style={{ ...td, color: T.faint }}>·</td>
                    <td style={{ ...td, color: T.faint }}>·</td>
                    <td style={{ ...td, color: T.faint }}>{b.mmMeta.toFixed(0)}</td>
                    <td style={{ ...td, textAlign: "left", paddingLeft: 14, color: T.faint }}>sin riego</td>
                  </tr>
                ))}
              {conRiego.length === 0 && !verTodos && (
                <tr>
                  <td colSpan={5} style={{ ...td, textAlign: "left", color: T.muted }}>
                    Ningún bloque regó en {etiquetaMes(r.anioMes)}.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </Section>

        <Section title="Temporada — acumulado por bloque" flush>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={{ ...th, textAlign: "left" }}>Bloque</th>
                <th style={th}>Horas</th>
                <th style={th}>mm aplicados</th>
                <th style={th}>m³ caudalímetro</th>
              </tr>
            </thead>
            <tbody>
              {temporada.map((b) => (
                <tr key={b.bloqueId}>
                  <td style={{ ...td, textAlign: "left" }}><CodigoBloque codigo={b.bloqueId} /></td>
                  <td style={td}>{b.horas}</td>
                  <td style={td}>{b.mmAplicados.toFixed(0)}</td>
                  <td style={td}>{b.m3Reales != null ? b.m3Reales.toLocaleString("es-CL") : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      </Stack>
    </Shell>
  );
}
