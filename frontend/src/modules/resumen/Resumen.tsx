/**
 * Resumen ejecutivo del campo: una sección por área (riego, clima… y más
 * adelante fertilización u otras), cada una con su semáforo. Las áreas con
 * panel a medida se registran en `PANELES`; el resto se dibuja con el panel
 * genérico. Desde acá se descarga el PDF y se envía por correo (mismo
 * contenido). Abajo sigue el detalle de reposición por bloque del mes y el
 * acumulado de la temporada.
 */
import { useMemo, useState, type ReactNode } from "react";
import { FileDown, Mail } from "lucide-react";
import { FONT_DISPLAY, FONT_MONO, FONT_SANS, T, toneReposicion } from "@/design/tokens";
import { CodigoBloque, Meter, Section, Stack, Stat, StatStrip } from "@/design/primitives";
import { NavSemana, PanelSeccion } from "@/design/tablero";
import { Shell } from "@/layout/Shell";
import { useCampo } from "@/context/CampoProvider";
import { useAuth } from "@/context/AuthProvider";
import { api, type DatosResumenRiego, type ResumenCampo, type ResumenEjecutivo, type SeccionResumen } from "@/api";
import { useAsync } from "@/lib/useAsync";
import { fechaLarga, isoHoy, NOM_MES, semanaDe, sumarDias } from "@/lib/semana";
import { PanelRiego } from "./PanelRiego";
import { EnviarResumenModal } from "./EnviarResumenModal";

const sinAnio = (iso: string) => fechaLarga(iso).replace(/ \d{4}$/, "");

/** Paneles a medida por id de sección. Una sección sin entrada acá usa `PanelSeccion`. */
const PANELES: Record<string, (p: { seccion: SeccionResumen; periodo: ResumenEjecutivo["periodo"] }) => ReactNode> = {
  riego: ({ seccion, periodo }) => <PanelRiego seccion={seccion as SeccionResumen<DatosResumenRiego>} periodo={periodo} />,
};

export function Resumen() {
  const { campoId } = useCampo();
  const { usuario } = useAuth();
  const [lunes, setLunes] = useState<string | undefined>(undefined);
  const ejecutivoQ = useAsync(() => api.resumenEjecutivo(campoId, lunes), [campoId, lunes]);
  const resumenQ = useAsync(() => api.resumen(campoId), [campoId]);
  const [enviar, setEnviar] = useState(false);
  const [generandoPdf, setGenerandoPdf] = useState(false);
  const r = ejecutivoQ.data;
  const lunesActual = semanaDe(isoHoy()).lunes;

  const pdf = async () => {
    if (!r) return;
    setGenerandoPdf(true);
    try {
      // La librería de PDF es pesada: se baja recién al generar el informe.
      const { descargarResumenPdf } = await import("@/lib/reporteResumenPdf");
      await descargarResumenPdf(r);
    } finally {
      setGenerandoPdf(false);
    }
  };

  return (
    <Shell
      titulo="Resumen"
      right={
        r && (
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <NavSemana
              numero={r.periodo.numero}
              desde={sinAnio(r.periodo.desde)}
              hasta={sinAnio(r.periodo.hasta)}
              onMover={(d) => setLunes(sumarDias(r.periodo.lunes, 7 * d))}
              sinSiguiente={r.periodo.lunes >= lunesActual}
            />
            <span style={{ width: 1, height: 28, background: T.line }} />
            <BotonAccion onClick={() => setEnviar(true)} icono={<Mail size={14} />}>
              Enviar por correo
            </BotonAccion>
            <BotonAccion onClick={() => void pdf()} icono={<FileDown size={14} />} primario disabled={generandoPdf}>
              {generandoPdf ? "Generando…" : "Descargar PDF"}
            </BotonAccion>
          </div>
        )
      }
    >
      {!r ? (
        <div style={{ color: ejecutivoQ.error ? T.alert : T.muted, fontFamily: FONT_SANS }}>
          {ejecutivoQ.error ? `No se pudo cargar el resumen: ${ejecutivoQ.error.message}` : "Cargando…"}
        </div>
      ) : (
        <Stack gap={28}>
          <div style={{ opacity: ejecutivoQ.loading ? 0.55 : 1, transition: "opacity 150ms", display: "grid", gap: 34 }}>
            {r.secciones.map((s) => (
              <div key={s.id}>{PANELES[s.id]?.({ seccion: s, periodo: r.periodo }) ?? <PanelSeccion seccion={s} />}</div>
            ))}
          </div>

          {resumenQ.data && <DetalleReposicion r={resumenQ.data} />}
        </Stack>
      )}

      {enviar && r && (
        <EnviarResumenModal resumen={r} sugeridos={usuario?.email ? [usuario.email] : []} onCerrar={() => setEnviar(false)} />
      )}
    </Shell>
  );
}

function BotonAccion({
  children,
  icono,
  onClick,
  primario,
  disabled,
}: {
  children: ReactNode;
  icono: ReactNode;
  onClick: () => void;
  primario?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={primario ? "btn-primario" : "btn-ghost"}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 7,
        fontFamily: FONT_SANS,
        fontSize: 12.5,
        fontWeight: 600,
        color: primario ? "#fff" : T.navy,
        background: primario ? (disabled ? T.faint : T.navy) : T.surface,
        border: primario ? "none" : `1px solid ${T.line}`,
        borderRadius: 6,
        padding: "8px 13px",
        cursor: disabled ? "default" : "pointer",
        whiteSpace: "nowrap",
      }}
    >
      {icono}
      {children}
    </button>
  );
}

/* ------------------------------------------ detalle de reposición (mensual) */

function fechaCorta(iso: string) {
  const [, m, d] = iso.split("-").map(Number);
  return `${d} ${NOM_MES[m - 1]}`;
}

function etiquetaMes(anioMes: string) {
  const [y, m] = anioMes.split("-").map(Number);
  return `${NOM_MES[m - 1]} ${y}`;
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

/** Reposición del último mes con riego real y acumulado de la temporada, por bloque. */
function DetalleReposicion({ r }: { r: ResumenCampo }) {
  const [verTodos, setVerTodos] = useState(false);
  const { conRiego, sinRiego, temporada } = useMemo(
    () => ({
      conRiego: r.reposicionPorBloque.filter((b) => b.horas > 0).sort((a, b) => a.reposicionPct - b.reposicionPct),
      sinRiego: r.reposicionPorBloque.filter((b) => b.horas === 0),
      temporada: [...r.temporadaPorBloque].sort((a, b) => b.horas - a.horas),
    }),
    [r],
  );
  const rep = r.reposicionMes;

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <h2 style={{ margin: 0, fontFamily: FONT_DISPLAY, fontSize: 16, fontWeight: 800, color: T.navy }}>
          Reposición hídrica — {etiquetaMes(r.anioMes)}
        </h2>
        <span style={{ fontFamily: FONT_MONO, fontSize: 10.5, color: T.muted }}>último mes con riego registrado</span>
      </div>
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

      <div className="rejilla-movil" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(420px, 1fr))", gap: 14, alignItems: "start" }}>
        <Section
          title={`Reposición por bloque — ${etiquetaMes(r.anioMes)}`}
          flush
          right={
            sinRiego.length > 0 && (
              <button
                onClick={() => setVerTodos((v) => !v)}
                style={{ fontFamily: FONT_MONO, fontSize: 10.5, color: T.navy, background: "none", border: "none", cursor: "pointer" }}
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
                  <td style={{ ...td, textAlign: "left" }}>
                    <CodigoBloque codigo={b.bloqueId} />
                  </td>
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
                  <td style={{ ...td, textAlign: "left" }}>
                    <CodigoBloque codigo={b.bloqueId} />
                  </td>
                  <td style={td}>{b.horas}</td>
                  <td style={td}>{b.mmAplicados.toFixed(0)}</td>
                  <td style={td}>{b.m3Reales != null ? b.m3Reales.toLocaleString("es-CL") : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      </div>
    </div>
  );
}

