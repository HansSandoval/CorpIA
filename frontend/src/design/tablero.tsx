/**
 * Piezas de tablero (resumen ejecutivo y precisión de riego). Todo se dibuja
 * desde el modelo genérico de secciones (`SeccionResumen`: KPIs, alertas,
 * series, tablas), así un área nueva (fertilización…) se ve bien sin
 * componentes propios — `PanelSeccion` la arma sola.
 */
import { NumeroAnimado } from "./motion/NumeroAnimado";
import type { ReactNode } from "react";
import { ChevronLeft, ChevronRight, FlaskConical } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type {
  EstadoCumplimiento,
  KpiReporte,
  SeccionResumen,
  Semaforo,
  SerieReporte,
  TablaReporte,
  TonoReporte,
} from "@/api";
import { FONT_DISPLAY, FONT_MONO, FONT_SANS, SOMBRA, T, toneComparacion } from "./tokens";
import { Section } from "./primitives";

/* ------------------------------------------------------------------ colores */

export const TONO: Record<TonoReporte, { color: string; soft: string }> = {
  ok: { color: T.crop, soft: T.cropSoft },
  atencion: { color: T.soil, soft: T.soilSoft },
  critico: { color: T.alert, soft: T.alertSoft },
  neutro: { color: T.inkSoft, soft: T.lineSoft },
};

export const SEMAFORO: Record<Semaforo, { color: string; soft: string; etiqueta: string }> = {
  ok: { ...TONO.ok, etiqueta: "En regla" },
  atencion: { ...TONO.atencion, etiqueta: "Atención" },
  critico: { ...TONO.critico, etiqueta: "Crítico" },
  sin_datos: { color: T.muted, soft: T.lineSoft, etiqueta: "Sin datos" },
};

/** Color de una barra de cumplimiento según la meta (≥ meta ok, ≥ 83% de la meta atención). */
export function colorContraMeta(v: number | null, meta?: number): string {
  if (v == null) return T.line;
  if (meta == null) return T.navy;
  if (v >= meta) return T.crop;
  return v >= meta * 0.83 ? T.soil : T.alert;
}

/* ---------------------------------------------------------------- etiquetas */

export function SemaforoChip({ semaforo }: { semaforo: Semaforo }) {
  const s = SEMAFORO[semaforo];
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        fontFamily: FONT_MONO,
        fontSize: 10.5,
        fontWeight: 600,
        letterSpacing: 0.4,
        textTransform: "uppercase",
        color: s.color,
        background: s.soft,
        borderRadius: 999,
        padding: "3px 10px 3px 8px",
        whiteSpace: "nowrap",
      }}
    >
      <span style={{ width: 7, height: 7, borderRadius: "50%", background: s.color }} />
      {s.etiqueta}
    </span>
  );
}

/** Aviso mínimo de que parte de los datos son simulados (no hay aún datos reales del controlador). */
export function MarcaSimulado() {
  return (
    <span
      title="Días sin datos reales del controlador: el riego de esos días es simulado. Desaparece al conectar el ICC."
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 5,
        fontFamily: FONT_MONO,
        fontSize: 10,
        color: T.soil,
        border: `1px dashed ${T.soil}`,
        borderRadius: 999,
        padding: "2px 9px",
        whiteSpace: "nowrap",
      }}
    >
      <FlaskConical size={11} /> riego simulado
    </span>
  );
}

/* --------------------------------------------------------- navegación semana */

export function NavSemana({
  numero,
  desde,
  hasta,
  onMover,
  sub,
  sinSiguiente,
}: {
  numero: number;
  desde: string;
  hasta: string;
  onMover: (delta: number) => void;
  sub?: string;
  /** No dejar avanzar más allá (p. ej. la semana en curso). */
  sinSiguiente?: boolean;
}) {
  const btn: React.CSSProperties = {
    display: "grid",
    placeItems: "center",
    width: 28,
    height: 28,
    border: `1px solid ${T.line}`,
    borderRadius: 5,
    background: T.surface,
    color: T.inkSoft,
    cursor: "pointer",
  };
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <button className="btn-ghost" style={btn} onClick={() => onMover(-1)} aria-label="Semana anterior">
        <ChevronLeft size={15} />
      </button>
      <div style={{ textAlign: "center", minWidth: 128 }}>
        <div style={{ fontFamily: FONT_DISPLAY, fontSize: 13, fontWeight: 700, color: T.ink }}>Semana {numero}</div>
        <div style={{ fontFamily: FONT_MONO, fontSize: 10, color: T.muted }}>
          {desde} — {hasta}
          {sub ? ` · ${sub}` : ""}
        </div>
      </div>
      <button
        className="btn-ghost"
        style={{ ...btn, opacity: sinSiguiente ? 0.4 : 1, cursor: sinSiguiente ? "default" : "pointer" }}
        onClick={() => !sinSiguiente && onMover(1)}
        disabled={sinSiguiente}
        aria-label="Semana siguiente"
      >
        <ChevronRight size={15} />
      </button>
    </div>
  );
}

/* ------------------------------------------------------------ franja de KPIs */

/**
 * Barra de instrumentos: KPIs en una franja, cada uno con su tono abajo. Se
 * reparte sola según el ancho (en pantallas angostas pasa a dos filas).
 */
export function FranjaKpis({ kpis }: { kpis: KpiReporte[] }) {
  return (
    <div
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(auto-fit, minmax(${kpis.length > 5 ? 140 : 160}px, 1fr))`,
        background: T.surface,
        border: `1px solid ${T.line}`,
        borderRadius: 6,
        boxShadow: SOMBRA,
        overflow: "hidden",
      }}
    >
      {kpis.map((k) => (
        <Kpi key={k.etiqueta} kpi={k} />
      ))}
    </div>
  );
}

function Kpi({ kpi }: { kpi: KpiReporte }) {
  const tono = TONO[kpi.tono ?? "neutro"];
  const destacado = kpi.tono && kpi.tono !== "neutro";
  return (
    <div style={{ position: "relative", padding: "12px 16px 15px", boxShadow: `inset -1px 0 0 ${T.lineSoft}, inset 0 -1px 0 ${T.lineSoft}` }}>
      <div
        style={{
          fontFamily: FONT_MONO,
          fontSize: 9.5,
          fontWeight: 500,
          letterSpacing: 0.6,
          textTransform: "uppercase",
          color: T.muted,
          lineHeight: 1.3,
          minHeight: 12,
        }}
      >
        {kpi.etiqueta}
      </div>
      <div style={{ display: "flex", alignItems: "baseline", gap: 5, marginTop: 6 }}>
        <span
          style={{
            fontFamily: FONT_MONO,
            fontSize: 22,
            fontWeight: 600,
            lineHeight: 1,
            color: destacado ? tono.color : T.ink,
            fontVariantNumeric: "tabular-nums",
            letterSpacing: -0.5,
          }}
        >
          <NumeroAnimado texto={kpi.valor} />
        </span>
        {kpi.unidad && <span style={{ fontFamily: FONT_MONO, fontSize: 11, color: T.faint }}>{kpi.unidad}</span>}
      </div>
      {kpi.detalle && (
        <div style={{ fontFamily: FONT_SANS, fontSize: 11, color: T.muted, marginTop: 5, lineHeight: 1.35 }}>{kpi.detalle}</div>
      )}
      <div style={{ position: "absolute", left: 16, right: 16, bottom: 0, height: 3, borderRadius: "3px 3px 0 0", background: destacado ? tono.color : T.lineSoft }} />
    </div>
  );
}

/* ------------------------------------------------------------ anillo de % */

/** Indicador circular de un porcentaje (cumplimiento), con la meta marcada. */
export function Anillo({ pct, semaforo, meta, tamano = 128 }: { pct: number | null; semaforo: Semaforo; meta?: number; tamano?: number }) {
  const r = 44;
  const c = 2 * Math.PI * r;
  const v = Math.max(0, Math.min(100, pct ?? 0));
  const color = SEMAFORO[semaforo].color;
  const angMeta = meta != null ? (meta / 100) * 360 - 90 : null;
  return (
    <svg width={tamano} height={tamano} viewBox="0 0 100 100" role="img" aria-label={pct == null ? "sin datos" : `${pct}%`}>
      <circle cx="50" cy="50" r={r} fill="none" stroke={T.lineSoft} strokeWidth="9" />
      <circle
        cx="50"
        cy="50"
        r={r}
        fill="none"
        stroke={color}
        strokeWidth="9"
        strokeLinecap="round"
        strokeDasharray={`${(v / 100) * c} ${c}`}
        transform="rotate(-90 50 50)"
        style={{ transition: "stroke-dasharray 500ms ease" }}
      />
      {angMeta != null && (
        <line
          x1={50 + 37 * Math.cos((angMeta * Math.PI) / 180)}
          y1={50 + 37 * Math.sin((angMeta * Math.PI) / 180)}
          x2={50 + 51 * Math.cos((angMeta * Math.PI) / 180)}
          y2={50 + 51 * Math.sin((angMeta * Math.PI) / 180)}
          stroke={T.ink}
          strokeWidth="1.5"
          opacity="0.55"
        />
      )}
      <text x="50" y="50" textAnchor="middle" dominantBaseline="central" style={{ fontFamily: FONT_MONO, fontSize: 21, fontWeight: 600, fill: T.ink }}>
        {pct == null ? "—" : `${Math.round(pct)}%`}
      </text>
    </svg>
  );
}

/* ---------------------------------------------------- estado de un bloque */

const ETIQUETA_ESTADO: Record<EstadoCumplimiento, string> = {
  ok: "Dentro de margen",
  bajo: "Bajo plan",
  sobre: "Sobre plan",
  no_regado: "Sin regar",
  sin_plan: "Sin plan",
  pendiente: "Pendiente",
};

export function EstadoChip({ estado }: { estado: EstadoCumplimiento }) {
  const t = toneComparacion(estado);
  return (
    <span
      style={{
        display: "inline-block",
        fontFamily: FONT_MONO,
        fontSize: 10.5,
        fontWeight: 500,
        color: t.color,
        background: t.soft,
        borderRadius: 3,
        padding: "2px 7px",
        whiteSpace: "nowrap",
      }}
    >
      {ETIQUETA_ESTADO[estado]}
    </span>
  );
}

/** Proporción de riegos por estado en una barra apilada, con leyenda. */
export function BarraDistribucion({
  partes,
}: {
  partes: { estado: EstadoCumplimiento; n: number }[];
}) {
  const total = partes.reduce((a, p) => a + p.n, 0);
  return (
    <div>
      <div style={{ display: "flex", height: 12, borderRadius: 3, overflow: "hidden", background: T.lineSoft }}>
        {total > 0 &&
          partes
            .filter((p) => p.n > 0)
            .map((p) => (
              <div
                key={p.estado}
                title={`${ETIQUETA_ESTADO[p.estado]}: ${p.n}`}
                style={{ width: `${(p.n / total) * 100}%`, background: toneComparacion(p.estado).color, transition: "width 400ms ease" }}
              />
            ))}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 14px", marginTop: 8 }}>
        {partes.map((p) => (
          <span key={p.estado} style={{ display: "inline-flex", alignItems: "center", gap: 6, fontFamily: FONT_MONO, fontSize: 10.5, color: T.inkSoft }}>
            <span style={{ width: 8, height: 8, borderRadius: 2, background: toneComparacion(p.estado).color }} />
            {ETIQUETA_ESTADO[p.estado].toLowerCase()} <b style={{ color: T.ink }}>{p.n}</b>
          </span>
        ))}
      </div>
    </div>
  );
}

/* ------------------------------------------------------ barra de desviación */

/**
 * Desviación del agua aplicada vs. plan, centrada en 0: la franja verde es el
 * margen aceptado (±6%); la barra crece hacia la izquierda si faltó agua y a
 * la derecha si sobró. Se satura en ±`rango`%.
 */
export function BarraDesviacion({ pct, margenPct = 6, rango = 30, ancho = 132 }: { pct: number | null; margenPct?: number; rango?: number; ancho?: number }) {
  const escala = (v: number) => (Math.max(-rango, Math.min(rango, v)) / rango) * (ancho / 2);
  const dentro = pct != null && Math.abs(pct) <= margenPct + 1e-9;
  const color = pct == null ? T.faint : dentro ? T.crop : Math.abs(pct) <= margenPct * 3 ? T.soil : T.alert;
  const x = pct == null ? 0 : escala(pct);
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
      <div style={{ position: "relative", width: ancho, height: 12, flexShrink: 0 }}>
        <div style={{ position: "absolute", left: 0, right: 0, top: 5, height: 2, background: T.lineSoft }} />
        <div
          style={{
            position: "absolute",
            left: ancho / 2 + escala(-margenPct),
            width: escala(margenPct) * 2,
            top: 1,
            height: 10,
            background: T.cropSoft,
            borderRadius: 2,
          }}
        />
        {pct != null && (
          <div
            style={{
              position: "absolute",
              left: ancho / 2 + Math.min(0, x),
              width: Math.max(2, Math.abs(x)),
              top: 3,
              height: 6,
              background: color,
              borderRadius: 1,
            }}
          />
        )}
        <div style={{ position: "absolute", left: ancho / 2 - 0.5, top: 0, width: 1, height: 12, background: T.ink, opacity: 0.45 }} />
      </div>
      <span style={{ fontFamily: FONT_MONO, fontSize: 11.5, fontWeight: 500, color, fontVariantNumeric: "tabular-nums", width: 50, textAlign: "right" }}>
        {pct == null ? "—" : `${pct > 0 ? "+" : pct < 0 ? "−" : "±"}${Math.abs(pct).toFixed(1)}%`}
      </span>
    </div>
  );
}

/* ------------------------------------------------------------------ gráficos */

const TOOLTIP_ESTILO = {
  contentStyle: {
    fontFamily: FONT_MONO,
    fontSize: 11,
    border: `1px solid ${T.line}`,
    borderRadius: 6,
    boxShadow: SOMBRA,
  },
  cursor: { fill: T.navySoft, opacity: 0.6 },
};

/** Gráfico de barras de una `SerieReporte` (con meta y/o serie de comparación). */
export function GraficoSerie({ serie, alto = 210, destacar }: { serie: SerieReporte; alto?: number; destacar?: number }) {
  const datos = serie.etiquetas.map((e, i) => ({
    etiqueta: e,
    valor: serie.valores[i],
    comparar: serie.comparar?.valores[i] ?? null,
  }));
  return (
    <ResponsiveContainer width="100%" height={alto}>
      <BarChart data={datos} margin={{ top: 8, right: 8, left: -14, bottom: 0 }} barGap={2}>
        <CartesianGrid vertical={false} stroke={T.lineSoft} />
        <XAxis dataKey="etiqueta" tick={{ fontFamily: FONT_MONO, fontSize: 10, fill: T.muted }} tickLine={false} axisLine={{ stroke: T.line }} />
        <YAxis
          tick={{ fontFamily: FONT_MONO, fontSize: 10, fill: T.muted }}
          tickLine={false}
          axisLine={false}
          domain={serie.unidad === "%" ? [0, 100] : [0, "auto"]}
          unit={serie.unidad === "%" ? "%" : ""}
        />
        <Tooltip
          {...TOOLTIP_ESTILO}
          formatter={(v, nombre) => [typeof v === "number" ? `${v.toLocaleString("es-CL")} ${serie.unidad}` : "—", nombre]}
        />
        {serie.comparar && <Legend iconType="square" iconSize={9} wrapperStyle={{ fontFamily: FONT_MONO, fontSize: 10.5 }} />}
        {serie.comparar && <Bar dataKey="comparar" name={serie.comparar.nombre} fill="#C3CCDB" radius={[2, 2, 0, 0]} maxBarSize={22} />}
        <Bar dataKey="valor" name={serie.nombre ?? serie.titulo} radius={[3, 3, 0, 0]} maxBarSize={serie.comparar ? 22 : 34} fill={T.navy}>
          {!serie.comparar &&
            datos.map((d, i) => (
              <Cell key={i} fill={colorContraMeta(d.valor, serie.meta)} fillOpacity={destacar == null || destacar === i ? 1 : 0.55} />
            ))}
        </Bar>
        {serie.meta != null && (
          <ReferenceLine
            y={serie.meta}
            stroke={T.ink}
            strokeDasharray="4 3"
            strokeOpacity={0.5}
            label={{ value: `meta ${serie.meta}${serie.unidad}`, position: "insideTopRight", fontFamily: FONT_MONO, fontSize: 9.5, fill: T.muted }}
          />
        )}
      </BarChart>
    </ResponsiveContainer>
  );
}

/* ------------------------------------------------------------------- tablas */

const th: React.CSSProperties = {
  fontFamily: FONT_MONO,
  fontSize: 9.5,
  fontWeight: 500,
  letterSpacing: 0.5,
  textTransform: "uppercase",
  color: T.muted,
  padding: "7px 12px",
  borderBottom: `1px solid ${T.line}`,
  whiteSpace: "nowrap",
};
const td: React.CSSProperties = {
  fontFamily: FONT_MONO,
  fontSize: 12,
  color: T.inkSoft,
  padding: "7px 12px",
  borderBottom: `1px solid ${T.lineSoft}`,
  fontVariantNumeric: "tabular-nums",
  whiteSpace: "nowrap",
};

export function TablaReporteVista({ tabla }: { tabla: TablaReporte }) {
  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse" }}>
        <thead>
          <tr>
            {tabla.columnas.map((c) => (
              <th key={c.titulo} style={{ ...th, textAlign: c.alinear === "izq" ? "left" : "right" }}>
                {c.titulo}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {tabla.filas.map((f, i) => (
            <tr key={i}>
              {f.celdas.map((v, j) => (
                <td
                  key={j}
                  style={{
                    ...td,
                    textAlign: tabla.columnas[j]?.alinear === "izq" ? "left" : "right",
                    color: j === 0 ? T.ink : T.inkSoft,
                    fontWeight: j === 0 ? 600 : 400,
                    boxShadow: j === 0 && f.tono && f.tono !== "neutro" ? `inset 3px 0 0 ${TONO[f.tono].color}` : undefined,
                  }}
                >
                  {v}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ---------------------------------------------------------------- alertas */

export function ListaAlertas({ alertas, vacio = "Sin alertas." }: { alertas: string[]; vacio?: string }) {
  if (!alertas.length) return <div style={{ fontFamily: FONT_SANS, fontSize: 12.5, color: T.muted }}>{vacio}</div>;
  return (
    <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 8 }}>
      {alertas.map((a) => (
        <li key={a} style={{ display: "flex", gap: 9, fontFamily: FONT_SANS, fontSize: 12.5, lineHeight: 1.45, color: T.inkSoft }}>
          <span style={{ flexShrink: 0, width: 6, height: 6, borderRadius: "50%", background: T.soil, marginTop: 6 }} />
          {a}
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------ sección genérica completa */

/** Encabezado estándar de una sección del resumen: título, semáforo y titular. */
export function CabeceraSeccion({ seccion, derecha }: { seccion: SeccionResumen; derecha?: ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <h2 style={{ margin: 0, fontFamily: FONT_DISPLAY, fontSize: 16, fontWeight: 800, color: T.navy, letterSpacing: -0.2 }}>
            {seccion.titulo}
          </h2>
          <SemaforoChip semaforo={seccion.semaforo} />
          {seccion.simulado && <MarcaSimulado />}
        </div>
        <p style={{ margin: "5px 0 0", fontFamily: FONT_SANS, fontSize: 13, color: T.inkSoft }}>{seccion.titular}</p>
      </div>
      {derecha}
    </div>
  );
}

/**
 * Cualquier sección del resumen dibujada solo con el modelo genérico. Es lo
 * que ven las áreas que no tienen un panel a medida (hoy clima; mañana
 * fertilización u otras).
 */
export function PanelSeccion({ seccion }: { seccion: SeccionResumen }) {
  return (
    <div style={{ display: "grid", gap: 12 }}>
      <CabeceraSeccion seccion={seccion} />
      <FranjaKpis kpis={seccion.kpis} />
      {(seccion.series.length > 0 || seccion.alertas.length > 0) && (
        <div className="rejilla-movil" style={{ display: "grid", gridTemplateColumns: seccion.alertas.length ? "minmax(0,2fr) minmax(260px,1fr)" : "1fr", gap: 12 }}>
          {seccion.series.map((s) => (
            <Section key={s.titulo} title={`${s.titulo} (${s.unidad})`}>
              <GraficoSerie serie={s} alto={190} />
            </Section>
          ))}
          {seccion.alertas.length > 0 && (
            <Section title="Alertas">
              <ListaAlertas alertas={seccion.alertas} />
            </Section>
          )}
        </div>
      )}
      {seccion.tablas.map((t) => (
        <Section key={t.titulo} title={t.titulo} flush>
          <TablaReporteVista tabla={t} />
        </Section>
      ))}
    </div>
  );
}
