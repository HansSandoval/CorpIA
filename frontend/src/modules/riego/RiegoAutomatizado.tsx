/**
 * Riego automatizado — el registro de lo que efectivamente se regó, por bloque y
 * día. Vista de lectura (lo llena el sistema / el informe del controlador).
 */
import { useMemo, useState } from "react";
import { FONT_MONO, FONT_SANS, T } from "@/design/tokens";
import { CodigoBloque, Section, Stack } from "@/design/primitives";
import { Shell } from "@/layout/Shell";
import { useCampo } from "@/context/CampoProvider";
import { api } from "@/api";
import { useAsync } from "@/lib/useAsync";
import { NOM_MES } from "@/lib/semana";

const th: React.CSSProperties = {
  fontFamily: FONT_MONO,
  fontSize: 10,
  fontWeight: 500,
  color: T.muted,
  textAlign: "right",
  padding: "6px 7px",
  borderBottom: `1px solid ${T.lineSoft}`,
  whiteSpace: "nowrap",
};
const td: React.CSSProperties = {
  fontFamily: FONT_MONO,
  fontSize: 11.5,
  color: T.inkSoft,
  textAlign: "right",
  padding: "5px 7px",
  borderBottom: `1px solid ${T.lineSoft}`,
  fontVariantNumeric: "tabular-nums",
};

function etiquetaMes(am: string) {
  const [y, m] = am.split("-").map(Number);
  return `${NOM_MES[m - 1]} ${y}`;
}

export function RiegoAutomatizado() {
  const { campoId, bloques } = useCampo();
  const registroQ = useAsync(() => api.registroDiario(campoId), [campoId]);
  const mensualQ = useAsync(() => api.registroMensual(campoId), [campoId]);
  const [mes, setMes] = useState<string>("");

  const meses = useMemo(
    () => [...new Set((registroQ.data ?? []).map((r) => r.fecha.slice(0, 7)))].sort(),
    [registroQ.data],
  );
  // por defecto: último mes con actividad real
  const mesActivo = useMemo(() => {
    if (mes) return mes;
    const m = mensualQ.data ?? [];
    const conDatos = [...meses]
      .reverse()
      .find((am) => m.filter((x) => x.anioMes === am && x.horas > 0).length > 4);
    return conDatos ?? meses[meses.length - 1] ?? "";
  }, [mes, meses, mensualQ.data]);

  const { dias, celda } = useMemo(() => {
    if (!mesActivo) return { dias: [] as number[], celda: new Map<string, number>() };
    const [y, mn] = mesActivo.split("-").map(Number);
    const total = new Date(y, mn, 0).getDate();
    const c = new Map<string, number>();
    for (const r of registroQ.data ?? []) {
      if (r.fecha.slice(0, 7) !== mesActivo) continue;
      c.set(`${r.bloqueId}|${Number(r.fecha.slice(8, 10))}`, r.horasRiego);
    }
    return { dias: Array.from({ length: total }, (_, i) => i + 1), celda: c };
  }, [mesActivo, registroQ.data]);

  const mensualMes = useMemo(
    () => new Map((mensualQ.data ?? []).filter((x) => x.anioMes === mesActivo).map((x) => [x.bloqueId, x])),
    [mensualQ.data, mesActivo],
  );

  const cargando = registroQ.loading || mensualQ.loading;

  return (
    <Shell
      titulo="Riego automatizado"
      right={
        meses.length > 0 && (
          <select
            value={mesActivo}
            onChange={(e) => setMes(e.target.value)}
            style={{
              fontFamily: FONT_MONO,
              fontSize: 11,
              color: T.ink,
              background: T.surface,
              border: `1px solid ${T.line}`,
              borderRadius: 3,
              padding: "5px 9px",
            }}
          >
            {meses.map((am) => (
              <option key={am} value={am}>
                {etiquetaMes(am)}
              </option>
            ))}
          </select>
        )
      }
    >
      {cargando ? (
        <div style={{ color: T.muted, fontFamily: FONT_SANS }}>Cargando…</div>
      ) : (
        <Stack>
          <Section title={`Horas regadas por día — ${etiquetaMes(mesActivo)}`} flush>
            <div style={{ overflowX: "auto" }}>
              <table style={{ borderCollapse: "collapse" }}>
                <thead>
                  <tr>
                    <th
                      style={{
                        ...th,
                        textAlign: "left",
                        position: "sticky",
                        left: 0,
                        background: T.surface,
                      }}
                    >
                      Bloque
                    </th>
                    {dias.map((d) => (
                      <th key={d} style={{ ...th, width: 26, padding: "6px 3px" }}>
                        {d}
                      </th>
                    ))}
                    <th style={{ ...th, width: 42 }}>Σ</th>
                  </tr>
                </thead>
                <tbody>
                  {bloques.map((b) => {
                    const total = mensualMes.get(b.id)?.horas ?? 0;
                    return (
                      <tr key={b.id}>
                        <td
                          style={{
                            ...td,
                            textAlign: "left",
                            position: "sticky",
                            left: 0,
                            background: T.surface,
                          }}
                        >
                          <CodigoBloque codigo={b.codigo} size={11.5} />
                        </td>
                        {dias.map((d) => {
                          const h = celda.get(`${b.id}|${d}`) ?? 0;
                          return (
                            <td
                              key={d}
                              style={{
                                ...td,
                                padding: "5px 3px",
                                textAlign: "center",
                                color: h === 0 ? T.lineSoft : h >= 4 ? T.water : T.inkSoft,
                                fontWeight: h >= 4 ? 600 : 400,
                              }}
                            >
                              {h || "·"}
                            </td>
                          );
                        })}
                        <td style={{ ...td, fontWeight: 600, color: T.ink }}>{total || "·"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Section>

          <Section title="Totales del mes" flush>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th style={{ ...th, textAlign: "left" }}>Bloque</th>
                  <th style={th}>Días</th>
                  <th style={th}>Horas</th>
                  <th style={th}>mm aplicados</th>
                  <th style={th}>m³ teóricos</th>
                  <th style={th}>m³ reales</th>
                </tr>
              </thead>
              <tbody>
                {bloques.map((b) => {
                  const x = mensualMes.get(b.id);
                  return (
                    <tr key={b.id}>
                      <td style={{ ...td, textAlign: "left" }}><CodigoBloque codigo={b.codigo} size={11.5} /></td>
                      <td style={td}>{x?.diasRegados || "·"}</td>
                      <td style={td}>{x?.horas || "·"}</td>
                      <td style={td}>{x ? x.mmAplicados.toFixed(0) : "·"}</td>
                      <td style={td}>{x?.m3Teoricos != null ? Math.round(x.m3Teoricos).toLocaleString("es-CL") : "·"}</td>
                      <td style={td}>{x?.m3Reales != null ? x.m3Reales.toLocaleString("es-CL") : "·"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Section>
        </Stack>
      )}
    </Shell>
  );
}
