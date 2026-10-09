/**
 * Panel de riego del resumen ejecutivo: la lectura de un vistazo (¿se está
 * regando lo planificado?), la tendencia, los sectores y los bloques que
 * requieren atención. Usa los mismos datos que el correo y el PDF.
 */
import { MARGEN_CUMPLIMIENTO, UMBRAL_CUMPLIMIENTO_OK, type DatosResumenRiego, type ResumenEjecutivo, type SeccionResumen } from "@/api";
import { CodigoBloque, Section } from "@/design/primitives";
import {
  Anillo,
  BarraDesviacion,
  BarraDistribucion,
  CabeceraSeccion,
  EstadoChip,
  FranjaKpis,
  GraficoSerie,
  ListaAlertas,
  SEMAFORO,
  colorContraMeta,
} from "@/design/tablero";
import { FONT_DISPLAY, FONT_MONO, FONT_SANS, SOMBRA, T } from "@/design/tokens";
import { fechaLarga } from "@/lib/semana";

const MARGEN_PCT = Math.round(MARGEN_CUMPLIMIENTO * 100);

export function PanelRiego({ seccion, periodo }: { seccion: SeccionResumen<DatosResumenRiego>; periodo: ResumenEjecutivo["periodo"] }) {
  const d = seccion.datos!;
  const i = d.indicadores;
  const [kCumpl, ...kResto] = seccion.kpis;
  const sem = SEMAFORO[seccion.semaforo];

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <CabeceraSeccion seccion={seccion} />

      {/* Lectura principal */}
      <div
        className="rejilla-movil"
        style={{
          display: "grid",
          gridTemplateColumns: "auto minmax(0,1fr)",
          gap: 24,
          alignItems: "center",
          background: T.surface,
          border: `1px solid ${T.line}`,
          borderLeft: `4px solid ${sem.color}`,
          borderRadius: 8,
          boxShadow: SOMBRA,
          padding: "18px 22px",
        }}
      >
        <Anillo pct={i.cumplimientoPct} semaforo={seccion.semaforo} meta={UMBRAL_CUMPLIMIENTO_OK} tamano={132} />
        <div style={{ minWidth: 0 }}>
          <div style={{ fontFamily: FONT_MONO, fontSize: 10, letterSpacing: 0.6, color: T.muted, textTransform: "uppercase" }}>
            {kCumpl?.etiqueta} · meta {UMBRAL_CUMPLIMIENTO_OK}%
          </div>
          <div style={{ fontFamily: FONT_DISPLAY, fontSize: 19, fontWeight: 700, color: T.ink, margin: "6px 0 4px", lineHeight: 1.25 }}>
            {i.diasEvaluados
              ? `${i.diasOk} de ${i.diasEvaluados} riegos dentro de ±${MARGEN_PCT}% de lo planificado`
              : "Sin riegos planificados que evaluar"}
          </div>
          <div style={{ fontFamily: FONT_SANS, fontSize: 12, color: T.muted, marginBottom: 14 }}>
            Evaluado del {fechaLarga(periodo.desde)} al {fechaLarga(periodo.evaluadoHasta)}
            {i.diasPendientes ? ` · ${i.diasPendientes} riegos planificados aún por evaluar` : ""}
          </div>
          <BarraDistribucion
            partes={[
              { estado: "ok", n: i.diasOk },
              { estado: "bajo", n: i.diasBajo },
              { estado: "sobre", n: i.diasSobre },
              { estado: "no_regado", n: i.diasNoRegados },
            ]}
          />
        </div>
      </div>

      <FranjaKpis kpis={kResto} />

      {/* Tendencia */}
      <div className="rejilla-movil" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(380px, 1fr))", gap: 14 }}>
        {seccion.series.map((s) => (
          <Section key={s.titulo} title={`${s.titulo} — últimas ${s.etiquetas.length} semanas`}>
            <GraficoSerie serie={s} alto={200} destacar={s.meta != null ? s.etiquetas.length - 1 : undefined} />
          </Section>
        ))}
      </div>

      {/* Sectores + alertas */}
      <div className="rejilla-movil" style={{ display: "grid", gridTemplateColumns: "minmax(0,3fr) minmax(280px,2fr)", gap: 14 }}>
        <Section title="Cumplimiento por sector" flush>
          <Sectores datos={d} />
        </Section>
        <Section title="Alertas de la semana">
          <ListaAlertas alertas={seccion.alertas} vacio="Todo dentro de lo planificado." />
        </Section>
      </div>

      {i.criticos.length > 0 && (
        <Section title={`Bloques que requieren atención (${i.criticos.length})`} flush>
          <BloquesCriticos datos={d} />
        </Section>
      )}
    </div>
  );
}

const th: React.CSSProperties = {
  fontFamily: FONT_MONO,
  fontSize: 9.5,
  fontWeight: 500,
  letterSpacing: 0.5,
  textTransform: "uppercase",
  color: T.muted,
  padding: "7px 12px",
  borderBottom: `1px solid ${T.line}`,
  textAlign: "right",
  whiteSpace: "nowrap",
};
const td: React.CSSProperties = {
  fontFamily: FONT_MONO,
  fontSize: 12,
  color: T.inkSoft,
  padding: "6px 12px",
  borderBottom: `1px solid ${T.lineSoft}`,
  textAlign: "right",
  fontVariantNumeric: "tabular-nums",
  whiteSpace: "nowrap",
};

function Sectores({ datos }: { datos: DatosResumenRiego }) {
  return (
    <table style={{ width: "100%", borderCollapse: "collapse" }}>
      <thead>
        <tr>
          <th style={{ ...th, textAlign: "left" }}>Sector</th>
          <th style={{ ...th, textAlign: "left", width: "40%" }}>Cumplimiento</th>
          <th style={th}>Plan / regado (h)</th>
          <th style={{ ...th, textAlign: "left" }}>Agua vs. plan</th>
        </tr>
      </thead>
      <tbody>
        {datos.indicadores.porSector.map((s) => {
          const color = colorContraMeta(s.cumplimientoPct, UMBRAL_CUMPLIMIENTO_OK);
          return (
            <tr key={s.sector}>
              <td style={{ ...td, textAlign: "left", fontWeight: 600, color: T.ink }}>{s.sector}</td>
              <td style={{ ...td, textAlign: "left" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <div style={{ position: "relative", flex: 1, minWidth: 120, height: 8, background: T.lineSoft, borderRadius: 2 }}>
                    <div style={{ position: "absolute", inset: 0, width: `${s.cumplimientoPct ?? 0}%`, background: color, borderRadius: 2 }} />
                    <div style={{ position: "absolute", left: `${UMBRAL_CUMPLIMIENTO_OK}%`, top: -2, bottom: -2, width: 1.5, background: T.ink, opacity: 0.5 }} />
                  </div>
                  <span style={{ width: 38, textAlign: "right", color, fontWeight: 600 }}>{s.cumplimientoPct == null ? "—" : `${Math.round(s.cumplimientoPct)}%`}</span>
                </div>
              </td>
              <td style={td}>
                {s.horasPlan.toLocaleString("es-CL")} / {s.horasRegadas.toLocaleString("es-CL")}
              </td>
              <td style={{ ...td, textAlign: "left" }}>
                <BarraDesviacion pct={s.desviacionPct} margenPct={MARGEN_PCT} ancho={96} />
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function BloquesCriticos({ datos }: { datos: DatosResumenRiego }) {
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr>
            <th style={{ ...th, textAlign: "left" }}>Bloque</th>
            <th style={{ ...th, textAlign: "left" }}>Sector</th>
            <th style={{ ...th, textAlign: "left" }}>Estado</th>
            <th style={th}>Plan (h)</th>
            <th style={th}>Regado (h)</th>
            <th style={{ ...th, textAlign: "left" }}>Agua vs. plan</th>
            <th style={th}>Sin regar</th>
            <th style={th}>Fuera ±{MARGEN_PCT}%</th>
          </tr>
        </thead>
        <tbody>
          {datos.indicadores.criticos.map((c) => (
            <tr key={c.bloqueId}>
              <td style={{ ...td, textAlign: "left" }}>
                <CodigoBloque codigo={c.bloqueId} />
              </td>
              <td style={{ ...td, textAlign: "left" }}>{c.sector}</td>
              <td style={{ ...td, textAlign: "left" }}>
                <EstadoChip estado={c.estado} />
              </td>
              <td style={td}>{c.horasPlan.toLocaleString("es-CL")}</td>
              <td style={td}>{c.horasRegadas.toLocaleString("es-CL")}</td>
              <td style={{ ...td, textAlign: "left" }}>
                <BarraDesviacion pct={c.desviacionPct} margenPct={MARGEN_PCT} ancho={110} />
              </td>
              <td style={{ ...td, color: c.diasNoRegados ? T.alert : T.faint, fontWeight: c.diasNoRegados ? 600 : 400 }}>{c.diasNoRegados || "·"}</td>
              <td style={{ ...td, color: c.diasFuera ? T.soil : T.faint, fontWeight: c.diasFuera ? 600 : 400 }}>{c.diasFuera || "·"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
