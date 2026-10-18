/**
 * Estación climática — la evapotranspiración de referencia (ETo). La histórica
 * es solo consulta: la planificación usa lo que se escribe semana a semana.
 */
import { useMemo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { FONT_MONO, FONT_SANS, T } from "@/design/tokens";
import { Section, Stack, Stat, StatStrip } from "@/design/primitives";
import { Shell } from "@/layout/Shell";
import { useCampo } from "@/context/CampoProvider";
import { api } from "@/api";
import { useAsync } from "@/lib/useAsync";
import { isoHoy, sumarDias } from "@/lib/semana";

const AXIS = { tick: { fontFamily: "IBM Plex Mono", fontSize: 10, fill: T.muted }, axisLine: { stroke: T.line } };
const TOOLTIP = { contentStyle: { fontFamily: "IBM Plex Mono", fontSize: 11, border: `1px solid ${T.line}`, borderRadius: 3 } };
const MESES = ["Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre", "Enero", "Febrero", "Marzo", "Abril"];

export function EstacionClimatica() {
  const { campoId } = useCampo();
  // Los últimos 6 meses bastan para la serie de 60 días y el promedio de 30:
  // el historial completo crece año a año y no se necesita acá.
  const climaQ = useAsync(() => api.climaDiario(campoId, sumarDias(isoHoy(), -183), isoHoy()), [campoId]);
  const histQ = useAsync(() => api.etoHistorico(campoId), [campoId]);

  const conDato = useMemo(() => (climaQ.data ?? []).filter((d) => d.eto != null), [climaQ.data]);
  const serie = useMemo(
    () => conDato.slice(-60).map((d) => ({ fecha: d.fecha.slice(5), eto: d.eto })),
    [conDato],
  );
  const ult = conDato[conDato.length - 1];
  const prom30 =
    conDato.length >= 1
      ? conDato.slice(-30).reduce((a, d) => a + (d.eto ?? 0), 0) / Math.min(30, conDato.length)
      : 0;

  const mensual = useMemo(() => {
    const by = new Map((histQ.data ?? []).map((e) => [e.mes, e]));
    return MESES.map((mes) => {
      const e = by.get(mes);
      return {
        mes: mes.slice(0, 3),
        "2023": e?.porAnio["2023"] ?? null,
        "2024": e?.porAnio["2024"] ?? null,
        "2025": e?.porAnio["2025"] ?? null,
      };
    });
  }, [histQ.data]);

  return (
    <Shell titulo="Estación climática">
      <Stack>
        {(climaQ.error || histQ.error) && (
          <div role="alert" style={{ color: T.muted, fontFamily: FONT_SANS }}>
            No se pudieron cargar todos los datos del clima. Recarga la página para reintentar.
          </div>
        )}
        <StatStrip>
          <Stat label="ETo última lectura" value={ult?.eto?.toFixed(2) ?? "—"} unit="mm/día" hint={ult?.fecha.slice(5)} accent={T.crop} />
          <Stat label="ETo promedio 30 días" value={prom30 ? prom30.toFixed(2) : "—"} unit="mm/día" />
          <Stat label="días con registro" value={conDato.length} />
        </StatStrip>

        <Section title="ETo diaria — últimos 60 días con registro" flush>
          <div style={{ padding: "12px 8px 4px" }}>
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={serie} margin={{ left: 0, right: 12, top: 4 }}>
                <CartesianGrid stroke={T.lineSoft} vertical={false} />
                <XAxis dataKey="fecha" {...AXIS} interval={6} />
                <YAxis {...AXIS} width={40} domain={[0, "auto"]} tickFormatter={(v: number) => `${v} mm`} />
                <Tooltip {...TOOLTIP} />
                <Line type="monotone" dataKey="eto" name="ETo" stroke={T.crop} strokeWidth={1.75} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </Section>

        <Section title="ETo mensual por año" flush>
          <div style={{ padding: "12px 8px 4px" }}>
            <ResponsiveContainer width="100%" height={260}>
              <BarChart data={mensual} margin={{ left: 0, right: 12, top: 4 }} barCategoryGap="22%">
                <CartesianGrid stroke={T.lineSoft} vertical={false} />
                <XAxis dataKey="mes" {...AXIS} />
                <YAxis {...AXIS} unit=" mm" width={44} />
                <Tooltip {...TOOLTIP} />
                <Legend wrapperStyle={{ fontFamily: "IBM Plex Mono", fontSize: 11 }} />
                <Bar dataKey="2023" name="2023" fill={T.soilSoft} />
                <Bar dataKey="2024" name="2024" fill={T.waterSoft} />
                <Bar dataKey="2025" name="2025" fill={T.water} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Section>

        <Section title="ETo histórica mensual" flush>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={thh("left")}>Mes</th>
                {["2020", "2021", "2022", "2023", "2024", "2025"].map((a) => (
                  <th key={a} style={thh("right")}>{a}</th>
                ))}
                <th style={thh("right")}>prom. 23–25</th>
              </tr>
            </thead>
            <tbody>
              {(histQ.data ?? [])
                .slice()
                .sort((a, b) => MESES.indexOf(a.mes) - MESES.indexOf(b.mes))
                .map((e) => (
                  <tr key={e.mes}>
                    <td style={tdd("left", T.ink)}>{e.mes}</td>
                    {["2020", "2021", "2022", "2023", "2024", "2025"].map((a) => (
                      <td key={a} style={tdd("right", T.inkSoft)}>
                        {e.porAnio[a] != null ? e.porAnio[a]!.toFixed(0) : "—"}
                      </td>
                    ))}
                    <td style={{ ...tdd("right", T.crop), fontWeight: 600 }}>
                      {e.promedio != null ? e.promedio.toFixed(1) : "—"}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </Section>
      </Stack>
    </Shell>
  );
}

function thh(align: "left" | "right"): React.CSSProperties {
  return {
    fontFamily: FONT_MONO, fontSize: 10, fontWeight: 500, letterSpacing: 0.4,
    textTransform: "uppercase", color: T.muted, textAlign: align,
    padding: "6px 10px", borderBottom: `1px solid ${T.lineSoft}`,
  };
}
function tdd(align: "left" | "right", color: string): React.CSSProperties {
  return {
    fontFamily: align === "right" ? FONT_MONO : FONT_SANS, fontSize: 12, color,
    textAlign: align, padding: "6px 10px", borderBottom: `1px solid ${T.lineSoft}`,
    fontVariantNumeric: "tabular-nums",
  };
}
