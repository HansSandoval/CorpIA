/**
 * Riego automatizado — el registro de lo que efectivamente se regó, por bloque y
 * día. Vista de lectura (lo llena el sistema / el informe del controlador).
 */
import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { FONT_MONO, FONT_SANS, T, toneComparacion } from "@/design/tokens";
import { CodigoBloque, Section, Stack, Stat, StatStrip } from "@/design/primitives";
import { Shell } from "@/layout/Shell";
import { useCampo } from "@/context/CampoProvider";
import { api } from "@/api";
import type { EstadoCumplimiento } from "@/api";
import { useAsync } from "@/lib/useAsync";
import { etiquetaDiaCorta, fechaLarga, isoHoy, moverSemana, NOM_MES, semanaDe, type Semana } from "@/lib/semana";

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

const navBtn: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  width: 26,
  height: 26,
  border: `1px solid ${T.line}`,
  borderRadius: 3,
  background: T.surface,
  color: T.inkSoft,
  cursor: "pointer",
};

const RESUMEN_ESTADOS: { estado: EstadoCumplimiento; label: string }[] = [
  { estado: "ok", label: "al día" },
  { estado: "bajo", label: "bajo plan" },
  { estado: "sobre", label: "sobre plan" },
  { estado: "no_regado", label: "sin regar" },
];

export function RiegoAutomatizado() {
  const { campoId, bloques } = useCampo();
  // Primero el índice de meses (liviano); el detalle se pide solo del mes elegido,
  // así la pantalla no se pone más lenta a medida que crece el historial.
  const mesesQ = useAsync(() => api.registroMeses(campoId), [campoId]);
  const [mes, setMes] = useState<string>("");
  const [semana, setSemana] = useState<Semana>(() => semanaDe(isoHoy()));
  const comparacionQ = useAsync(
    () => api.comparacionRiego(campoId, semana.dias[0], semana.dias[6]),
    [campoId, semana.lunes],
  );

  const meses = useMemo(() => (mesesQ.data ?? []).map((m) => m.anioMes), [mesesQ.data]);
  // por defecto: último mes con actividad real (más de 4 bloques regados)
  const mesActivo = useMemo(() => {
    if (mes) return mes;
    const conDatos = [...(mesesQ.data ?? [])].reverse().find((m) => m.bloquesConRiego > 4);
    return conDatos?.anioMes ?? meses[meses.length - 1] ?? "";
  }, [mes, meses, mesesQ.data]);

  const registroQ = useAsync(() => {
    if (!mesActivo) return Promise.resolve([]);
    const [y, mn] = mesActivo.split("-").map(Number);
    const fin = `${mesActivo}-${String(new Date(y, mn, 0).getDate()).padStart(2, "0")}`;
    return api.registroDiario(campoId, `${mesActivo}-01`, fin);
  }, [campoId, mesActivo]);
  const mensualQ = useAsync(
    () => (mesActivo ? api.registroMensual(campoId, Number(mesActivo.slice(0, 4))) : Promise.resolve([])),
    [campoId, mesActivo.slice(0, 4)],
  );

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

  const cargando = mesesQ.loading || registroQ.loading || mensualQ.loading;

  const porBloque = useMemo(
    () => new Map((comparacionQ.data?.bloques ?? []).map((b) => [b.bloqueId, b])),
    [comparacionQ.data],
  );
  const resumenEstados = useMemo(() => {
    const cont = new Map<EstadoCumplimiento, number>();
    for (const b of comparacionQ.data?.bloques ?? []) cont.set(b.estado, (cont.get(b.estado) ?? 0) + 1);
    return cont;
  }, [comparacionQ.data]);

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
          <Section
            title="Cumplimiento del plan"
            flush
            right={
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <button style={navBtn} onClick={() => setSemana(moverSemana(semana, -1))}>
                  <ChevronLeft size={14} />
                </button>
                <div style={{ textAlign: "right" }}>
                  <div style={{ fontFamily: FONT_MONO, fontSize: 11, fontWeight: 600, color: T.ink }}>
                    Semana {semana.numero}
                  </div>
                  <div style={{ fontFamily: FONT_MONO, fontSize: 9.5, color: T.muted }}>
                    {fechaLarga(semana.dias[0])} — {fechaLarga(semana.dias[6])}
                  </div>
                </div>
                <button style={navBtn} onClick={() => setSemana(moverSemana(semana, 1))}>
                  <ChevronRight size={14} />
                </button>
              </div>
            }
          >
            {comparacionQ.loading || !comparacionQ.data ? (
              <div style={{ color: T.muted, fontFamily: FONT_SANS, padding: "4px 0" }}>Cargando…</div>
            ) : (
              <Stack>
                <StatStrip>
                  {RESUMEN_ESTADOS.map(({ estado, label }) => (
                    <Stat
                      key={estado}
                      label={label}
                      value={resumenEstados.get(estado) ?? 0}
                      unit={`/ ${bloques.length}`}
                      accent={(resumenEstados.get(estado) ?? 0) > 0 ? toneComparacion(estado).color : undefined}
                    />
                  ))}
                </StatStrip>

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
                        {semana.dias.map((d) => {
                          const { dia, num } = etiquetaDiaCorta(d);
                          return (
                            <th key={d} style={{ ...th, width: 40 }}>
                              {dia} {num}
                            </th>
                          );
                        })}
                        <th style={{ ...th, width: 70 }}>regado / plan</th>
                      </tr>
                    </thead>
                    <tbody>
                      {bloques.map((b) => {
                        const res = porBloque.get(b.id);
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
                            {semana.dias.map((d, i) => {
                              const c = res?.dias[i];
                              const tone = c ? toneComparacion(c.estado) : toneComparacion("sin_plan");
                              const conPlan = c && c.estado !== "sin_plan";
                              return (
                                <td
                                  key={d}
                                  title={c && conPlan ? `plan ${c.planificado}h · regado ${c.regado}h` : undefined}
                                  style={{
                                    ...td,
                                    padding: "5px 3px",
                                    textAlign: "center",
                                    color: conPlan ? tone.color : T.lineSoft,
                                    fontWeight: conPlan && c.estado !== "ok" ? 600 : 400,
                                  }}
                                >
                                  {conPlan ? c.regado || "0" : "·"}
                                </td>
                              );
                            })}
                            <td
                              style={{
                                ...td,
                                fontWeight: 600,
                                color: res ? toneComparacion(res.estado).color : T.ink,
                              }}
                            >
                              {res ? `${res.regadoTotal} / ${res.planificadoTotal}` : "·"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </Stack>
            )}
          </Section>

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
