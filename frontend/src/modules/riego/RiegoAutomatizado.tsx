/**
 * Riego automatizado — ¿se regó lo planificado? Precisión semana a semana
 * (plan vs. real con margen ±6%), por sector y por bloque, más el registro de
 * lo efectivamente regado por día y los totales del mes. Vista de lectura (lo
 * llena el sistema / el informe del controlador).
 */
import { Fragment, useMemo, useState } from "react";
import { FONT_DISPLAY, FONT_MONO, FONT_SANS, T, toneComparacion } from "@/design/tokens";
import { CodigoBloque, Section, Stack } from "@/design/primitives";
import { BarraDesviacion, EstadoChip, FranjaKpis, GraficoSerie, MarcaSimulado, NavSemana } from "@/design/tablero";
import { Shell } from "@/layout/Shell";
import { useCampo } from "@/context/CampoProvider";
import { api, MARGEN_CUMPLIMIENTO, UMBRAL_CUMPLIMIENTO_OK } from "@/api";
import type { ComparacionCelda, EstadoCumplimiento, IndicadoresCumplimiento, KpiReporte, ResumenBloqueComparacion, SemanaCumplimiento } from "@/api";
import { useAsync } from "@/lib/useAsync";
import { num, pct, pctSigno, tonoDe, tonoDesviacion } from "@/lib/formatoResumen";
import { etiquetaDiaCorta, fechaLarga, isoHoy, mesDeSemana, moverSemana, NOM_MES, primeraSemanaDelMes, semanaDe, type Semana } from "@/lib/semana";
import { ControlHeladas, CortesCaudalIcc, HistorialIcc, useCargaIcc } from "./InformeIcc";
import { regoSinPlan, sinPlanificarDe } from "@/lib/sinPlanificar";

const MARGEN_PCT = Math.round(MARGEN_CUMPLIMIENTO * 100);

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
const sinAnio = (iso: string) => fechaLarga(iso).replace(/ \d{4}$/, "");

type Filtro = EstadoCumplimiento | "todos" | "atencion";

const FILTROS: { id: Filtro; label: string }[] = [
  { id: "todos", label: "Todos" },
  { id: "atencion", label: "Requieren atención" },
  { id: "ok", label: "Dentro de margen" },
  { id: "bajo", label: "Bajo plan" },
  { id: "sobre", label: "Sobre plan" },
  { id: "no_regado", label: "Sin regar" },
  { id: "pendiente", label: "Pendiente" },
];

const coincide = (f: Filtro, e: EstadoCumplimiento) =>
  f === "todos" || (f === "atencion" ? e === "bajo" || e === "sobre" || e === "no_regado" : f === e);

// Orden "peor primero": sin regar, bajo, sobre, ok, pendiente, sin plan.
const GRAVEDAD: EstadoCumplimiento[] = ["no_regado", "bajo", "sobre", "ok", "pendiente", "sin_plan"];

/** KPIs de la semana a partir de los indicadores (mismas reglas que el resumen ejecutivo). */
function kpisSemana(i: IndicadoresCumplimiento): KpiReporte[] {
  const sinDatos = i.diasEvaluados === 0;
  return [
    {
      etiqueta: "Cumplimiento del plan",
      valor: pct(i.cumplimientoPct),
      detalle: sinDatos ? "sin riegos evaluables" : `${i.diasOk} de ${i.diasEvaluados} riegos dentro de ±${MARGEN_PCT}%`,
      tono: tonoDe(i.semaforo),
    },
    {
      etiqueta: "Agua aplicada vs. plan",
      valor: pctSigno(i.desviacionPct),
      detalle: `${num(i.horasRegadas, 1)} h de ${num(i.horasPlan, 1)} h`,
      tono: tonoDesviacion(i.desviacionPct, MARGEN_PCT),
    },
    { etiqueta: "Volumen aplicado", valor: num(i.m3Regados), unidad: "m³", detalle: `plan ${num(i.m3Plan)} m³`, tono: "neutro" },
    {
      etiqueta: "Riegos no realizados",
      valor: num(i.diasNoRegados),
      detalle: i.diasNoRegados ? "días con plan y sin riego" : "ninguno",
      tono: i.diasNoRegados ? "critico" : sinDatos ? "neutro" : "ok",
    },
    {
      etiqueta: `Fuera de ±${MARGEN_PCT}%`,
      valor: num(i.diasBajo + i.diasSobre),
      unidad: "riegos",
      detalle: `${i.diasBajo} bajo plan · ${i.diasSobre} sobre plan`,
      tono: i.diasBajo + i.diasSobre ? "atencion" : sinDatos ? "neutro" : "ok",
    },
    {
      etiqueta: "Por evaluar",
      valor: num(i.diasPendientes),
      unidad: "riegos",
      detalle: i.horasFueraDePlan ? `${num(i.horasFueraDePlan, 1)} h regadas fuera de plan` : "planificados desde hoy",
      tono: "neutro",
    },
  ];
}

export function RiegoAutomatizado() {
  const { campoId, bloques } = useCampo();
  // Primero el índice de meses (liviano); el detalle se pide solo del mes elegido,
  // así la pantalla no se pone más lenta a medida que crece el historial.
  // Sube cuando se carga o se deshace un informe del ICC: todo lo de esta pantalla sale del riego real.
  const [versionRiego, setVersionRiego] = useState(0);
  const carga = useCargaIcc(campoId, () => setVersionRiego((v) => v + 1));
  const mesesQ = useAsync(() => api.registroMeses(campoId), [campoId, versionRiego]);
  const [semana, setSemana] = useState<Semana>(() => semanaDe(isoHoy()));
  const [filtro, setFiltro] = useState<Filtro>("todos");
  const [orden, setOrden] = useState<"campo" | "peor">("campo");
  const comparacionQ = useAsync(
    () => api.comparacionRiego(campoId, semana.dias[0], semana.dias[6]),
    [campoId, semana.lunes, versionRiego],
  );
  const tendenciaQ = useAsync(() => api.tendenciaRiego(campoId, 8, semana.lunes), [campoId, semana.lunes, versionRiego]);

  const meses = useMemo(() => (mesesQ.data ?? []).map((m) => m.anioMes), [mesesQ.data]);
  // El mes sale de la semana que se está viendo, y elegir un mes lleva a su primera semana: así el
  // selector y las tablas del mes siempre están de acuerdo con la semana de arriba.
  const mesActivo = mesDeSemana(semana);
  const opcionesMes = useMemo(() => [...new Set([...meses, mesActivo])].sort(), [meses, mesActivo]);
  const irAlMes = (am: string) => {
    const primera = primeraSemanaDelMes(am);
    setSemana(primera.lunes > semanaDe(isoHoy()).lunes ? semanaDe(isoHoy()) : primera);
  };

  const registroQ = useAsync(() => {
    if (!mesActivo) return Promise.resolve([]);
    const [y, mn] = mesActivo.split("-").map(Number);
    const fin = `${mesActivo}-${String(new Date(y, mn, 0).getDate()).padStart(2, "0")}`;
    return api.registroDiario(campoId, `${mesActivo}-01`, fin);
  }, [campoId, mesActivo, versionRiego]);
  const mensualQ = useAsync(
    () => (mesActivo ? api.registroMensual(campoId, Number(mesActivo.slice(0, 4))) : Promise.resolve([])),
    [campoId, mesActivo.slice(0, 4), versionRiego],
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

  const cargandoMes = mesesQ.loading || registroQ.loading || mensualQ.loading;
  const comp = comparacionQ.data;
  const ind = comp?.indicadores;

  const porBloque = useMemo(() => new Map((comp?.bloques ?? []).map((b) => [b.bloqueId, b])), [comp]);
  const conteo = useMemo(() => {
    const c = new Map<Filtro, number>();
    for (const f of FILTROS) c.set(f.id, (comp?.bloques ?? []).filter((b) => coincide(f.id, b.estado)).length);
    return c;
  }, [comp]);

  const sectores = useMemo(() => {
    const visibles = bloques.filter((b) => {
      const r = porBloque.get(b.id);
      return r ? coincide(filtro, r.estado) : filtro === "todos";
    });
    if (orden === "peor") {
      const ordenados = [...visibles].sort((a, b) => {
        const ra = porBloque.get(a.id);
        const rb = porBloque.get(b.id);
        const ga = GRAVEDAD.indexOf(ra?.estado ?? "sin_plan");
        const gb = GRAVEDAD.indexOf(rb?.estado ?? "sin_plan");
        return ga - gb || Math.abs(rb?.desviacionPct ?? 0) - Math.abs(ra?.desviacionPct ?? 0);
      });
      return [{ sector: null as string | null, bloques: ordenados }];
    }
    const grupos = new Map<string, typeof bloques>();
    for (const b of visibles) grupos.set(b.sector, [...(grupos.get(b.sector) ?? []), b]);
    return [...grupos.entries()].map(([sector, bs]) => ({ sector: sector as string | null, bloques: bs }));
  }, [bloques, porBloque, filtro, orden]);

  const hoy = isoHoy();
  const lunesActual = semanaDe(hoy).lunes;
  const seriesTendencia = useMemo(() => construirSeries(tendenciaQ.data ?? []), [tendenciaQ.data]);

  return (
    <Shell
      titulo="Riego automatizado"
    >
      <Stack gap={16}>
        {/* ---------------------------------------------- informes del ICC (arriba: es lo primero que se hace) */}
        <HistorialIcc campoId={campoId} carga={carga} />

        {/* ---------------------------------------------- precisión de la semana */}
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <h2 style={{ margin: 0, fontFamily: FONT_DISPLAY, fontSize: 16, fontWeight: 800, color: T.navy }}>Precisión del riego</h2>
            <span style={{ fontFamily: FONT_MONO, fontSize: 10.5, color: T.muted }}>plan vs. real · margen ±{MARGEN_PCT}%</span>
            {comp?.simulado && <MarcaSimulado />}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <select
              value={mesActivo}
              onChange={(e) => irAlMes(e.target.value)}
              aria-label="Ir a un mes"
              style={{ fontFamily: FONT_MONO, fontSize: 11, color: T.ink, background: T.surface, border: `1px solid ${T.line}`, borderRadius: 4, padding: "6px 9px" }}
            >
              {opcionesMes.map((am) => (
                <option key={am} value={am}>
                  {etiquetaMes(am)}
                </option>
              ))}
            </select>
            <NavSemana
              numero={semana.numero}
              desde={sinAnio(semana.dias[0])}
              hasta={sinAnio(semana.dias[6])}
              onMover={(d) => setSemana(moverSemana(semana, d))}
              sinSiguiente={semana.lunes >= lunesActual}
            />
          </div>
        </div>

        {!ind ? (
          <div style={{ color: comparacionQ.error ? T.alert : T.muted, fontFamily: FONT_SANS }}>
            {comparacionQ.error ? `No se pudo cargar la comparación: ${comparacionQ.error.message}` : "Cargando…"}
          </div>
        ) : (
          <div style={{ display: "grid", gap: 14, opacity: comparacionQ.loading ? 0.55 : 1, transition: "opacity 150ms" }}>
            <FranjaKpis kpis={kpisSemana(ind)} />

            <Section
              title="Plan vs. regado por bloque"
              flush
              right={
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  {FILTROS.map((f) => {
                    const n = conteo.get(f.id) ?? 0;
                    if (f.id !== "todos" && n === 0) return null;
                    const activo = filtro === f.id;
                    const tono = f.id === "todos" || f.id === "atencion" ? { color: T.navy, soft: T.navySoft } : toneComparacion(f.id);
                    return (
                      <button
                        key={f.id}
                        onClick={() => setFiltro(f.id)}
                        style={{
                          fontFamily: FONT_MONO,
                          fontSize: 10.5,
                          color: activo ? "#fff" : tono.color,
                          background: activo ? tono.color : tono.soft,
                          border: "none",
                          borderRadius: 999,
                          padding: "4px 10px",
                          cursor: "pointer",
                        }}
                      >
                        {f.label} {n}
                      </button>
                    );
                  })}
                  <span style={{ width: 1, height: 18, background: T.line, margin: "0 4px" }} />
                  <select
                    value={orden}
                    onChange={(e) => setOrden(e.target.value as "campo" | "peor")}
                    aria-label="Orden"
                    style={{ fontFamily: FONT_MONO, fontSize: 10.5, color: T.inkSoft, background: T.surface, border: `1px solid ${T.line}`, borderRadius: 4, padding: "3px 6px" }}
                  >
                    <option value="campo">por sector</option>
                    <option value="peor">peor primero</option>
                  </select>
                </div>
              }
            >
              <div style={{ overflowX: "auto" }}>
                <table style={{ borderCollapse: "collapse", width: "100%" }}>
                  <thead>
                    <tr>
                      <th style={{ ...th, textAlign: "left", position: "sticky", left: 0, background: T.surface, paddingLeft: 14 }}>Bloque</th>
                      {semana.dias.map((d) => {
                        const { dia, num: n } = etiquetaDiaCorta(d);
                        return (
                          <th key={d} style={{ ...th, textAlign: "center", width: 54, color: d === hoy ? T.navy : T.muted, fontWeight: d === hoy ? 700 : 500 }}>
                            {dia} {n}
                          </th>
                        );
                      })}
                      <th style={th}>Plan h</th>
                      <th style={th}>Regado h</th>
                      <th style={{ ...th, textAlign: "left", paddingLeft: 14 }}>Agua vs. plan</th>
                      <th style={{ ...th, textAlign: "left", paddingRight: 14 }}>Estado</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sectores.map((g) => {
                      const s = g.sector != null ? ind.porSector.find((x) => x.sector === g.sector) : undefined;
                      return (
                        <Fragment key={g.sector ?? "todos"}>
                          {g.sector != null && (
                            <tr>
                              <td colSpan={7 + 5} style={{ background: T.bg, padding: "6px 14px", borderBottom: `1px solid ${T.line}` }}>
                                <div style={{ display: "flex", alignItems: "center", gap: 16, flexWrap: "wrap" }}>
                                  <span style={{ fontFamily: FONT_MONO, fontSize: 10.5, fontWeight: 600, letterSpacing: 0.6, color: T.ink }}>SECTOR {g.sector}</span>
                                  {s && s.diasEvaluados > 0 && (
                                    <>
                                      <span style={{ fontFamily: FONT_MONO, fontSize: 10.5, color: toneSemaforo(s.semaforo) }}>
                                        cumplimiento {pct(s.cumplimientoPct)}
                                      </span>
                                      <BarraDesviacion pct={s.desviacionPct} margenPct={MARGEN_PCT} ancho={80} />
                                    </>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )}
                          {g.bloques.map((b) => (
                            <FilaBloque key={b.id} codigo={b.codigo} res={porBloque.get(b.id)} hoy={hoy} />
                          ))}
                        </Fragment>
                      );
                    })}
                    {sectores.every((g) => g.bloques.length === 0) && (
                      <tr>
                        <td colSpan={12} style={{ ...td, textAlign: "left", padding: "14px", color: T.muted, fontFamily: FONT_SANS }}>
                          Ningún bloque con ese estado esta semana.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <Leyenda />
            </Section>

            <CortesCaudalIcc campoId={campoId} semana={semana} carga={carga} />
            <ControlHeladas campoId={campoId} semana={semana} carga={carga} />
          </div>
        )}

        {/* ------------------------------------------------- tendencia */}
        {seriesTendencia && (
          <div className="rejilla-movil" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(380px, 1fr))", gap: 14 }}>
            <Section title="Cumplimiento semana a semana (%)">
              <GraficoSerie serie={seriesTendencia.cumplimiento} alto={200} destacar={seriesTendencia.cumplimiento.etiquetas.length - 1} />
            </Section>
            <Section title="Horas regadas vs. planificadas (h)">
              <GraficoSerie serie={seriesTendencia.horas} alto={200} />
            </Section>
          </div>
        )}

        {/* ------------------------------------------------- registro del mes */}
        {cargandoMes ? (
          <div style={{ color: T.muted, fontFamily: FONT_SANS }}>Cargando…</div>
        ) : (
          <>
            <Section title={`Horas regadas por día — ${etiquetaMes(mesActivo)}`} flush>
              <div style={{ overflowX: "auto" }}>
                <table style={{ borderCollapse: "collapse" }}>
                  <thead>
                    <tr>
                      <th style={{ ...th, textAlign: "left", position: "sticky", left: 0, background: T.surface }}>Bloque</th>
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
                          <td style={{ ...td, textAlign: "left", position: "sticky", left: 0, background: T.surface }}>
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
                        <td style={{ ...td, textAlign: "left" }}>
                          <CodigoBloque codigo={b.codigo} size={11.5} />
                        </td>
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
          </>
        )}
      </Stack>
    </Shell>
  );
}

const toneSemaforo = (s: string) => (s === "ok" ? T.crop : s === "atencion" ? T.soil : s === "critico" ? T.alert : T.muted);

function construirSeries(t: SemanaCumplimiento[]) {
  if (!t.length) return null;
  const etiquetas = t.map((s) => `S${s.numero}`);
  return {
    cumplimiento: {
      titulo: "Cumplimiento semanal",
      nombre: "Cumplimiento",
      unidad: "%",
      etiquetas,
      valores: t.map((s) => s.cumplimientoPct),
      meta: UMBRAL_CUMPLIMIENTO_OK,
    },
    horas: {
      titulo: "Horas regadas vs. planificadas",
      nombre: "Regado",
      unidad: "h",
      etiquetas,
      valores: t.map((s) => (s.diasEvaluados ? s.horasRegadas : null)),
      comparar: { nombre: "Plan", valores: t.map((s) => (s.diasEvaluados ? s.horasPlan : null)) },
    },
  };
}

function textoCelda(c: ComparacionCelda): string {
  const desv = c.planificado > 0 && c.regado > 0 ? ` (${pctSigno(((c.regado - c.planificado) / c.planificado) * 100)})` : "";
  const base =
    c.estado === "sin_plan"
      ? c.regado > 0
        ? `Sin plan · regado ${num(c.regado, 1)} h`
        : "Sin plan"
      : c.estado === "pendiente"
        ? `Plan ${num(c.planificado, 1)} h · por evaluar`
        : `Plan ${num(c.planificado, 1)} h · regado ${num(c.regado, 1)} h${desv}`;
  return c.fuente === "simulado" ? `${base} · simulado` : base;
}

function FilaBloque({ codigo, res, hoy }: { codigo: string; res: ResumenBloqueComparacion | undefined; hoy: string }) {
  const dias = res?.dias ?? Array.from({ length: 7 }, () => null);
  // El total de la fila es lo de los días con plan; lo regado sin plan va en su propia fila, debajo.
  const { hay: sinPlanificar, regadoConPlan, regadoSinPlan } = sinPlanificarDe(res);
  return (
    <>
      <tr>
        <td style={{ ...td, textAlign: "left", position: "sticky", left: 0, background: T.surface, paddingLeft: 14 }}>
          <CodigoBloque codigo={codigo} size={11.5} />
        </td>
        {dias.map((c, i) => (
          <td key={i} style={{ ...td, padding: "3px 3px", textAlign: "center", background: c?.fecha === hoy ? "rgba(34,57,122,0.035)" : undefined }}>
            {c && !regoSinPlan(c) ? <CeldaDia c={c} /> : <span style={{ color: T.lineSoft }}>·</span>}
          </td>
        ))}
        <td style={td}>{res && res.planificadoTotal ? num(res.planificadoTotal, 1) : "·"}</td>
        <td style={{ ...td, color: T.ink, fontWeight: 600 }}>{regadoConPlan ? num(regadoConPlan, 1) : "·"}</td>
        <td style={{ ...td, textAlign: "left", paddingLeft: 14 }}>
          {res && res.desviacionPct != null ? <BarraDesviacion pct={res.desviacionPct} margenPct={MARGEN_PCT} ancho={104} /> : <span style={{ color: T.faint }}>—</span>}
        </td>
        <td style={{ ...td, textAlign: "left", paddingRight: 14 }}>{res && res.estado !== "sin_plan" ? <EstadoChip estado={res.estado} /> : <span style={{ color: T.faint }}>—</span>}</td>
      </tr>
      {sinPlanificar && res && (
        <tr data-fila="sin-planificar">
          <td
            style={{
              ...td,
              textAlign: "left",
              position: "sticky",
              left: 0,
              background: T.surface,
              paddingLeft: 28,
              paddingTop: 1,
              fontSize: 10.5,
              fontStyle: "italic",
              color: T.water,
            }}
          >
            sin planificar
          </td>
          {dias.map((c, i) => (
            <td key={i} style={{ ...td, padding: "1px 3px 5px", textAlign: "center", background: c?.fecha === hoy ? "rgba(34,57,122,0.035)" : undefined }}>
              {regoSinPlan(c) ? <CeldaDia c={c} /> : <span style={{ color: T.lineSoft }}>·</span>}
            </td>
          ))}
          <td style={td}>·</td>
          <td style={{ ...td, color: T.water, fontWeight: 600 }}>{num(regadoSinPlan, 1)}</td>
          <td style={td} />
          <td style={td} />
        </tr>
      )}
    </>
  );
}

/** Celda de un día: lo regado, con el color del estado; planificado sin evaluar aún, contorneado. */
function CeldaDia({ c }: { c: ComparacionCelda }) {
  const t = toneComparacion(c.estado);
  const simulado = c.fuente === "simulado";
  const comun: React.CSSProperties = {
    display: "inline-block",
    minWidth: 38,
    borderRadius: 3,
    padding: "3px 4px",
    fontFamily: FONT_MONO,
    fontSize: 11,
    lineHeight: 1.2,
  };
  if (c.estado === "sin_plan") {
    return c.regado > 0 ? (
      <span title={textoCelda(c)} style={{ ...comun, color: T.water, border: `1px dashed ${T.water}` }}>
        {num(c.regado, 1)}
      </span>
    ) : (
      <span style={{ color: T.lineSoft }}>·</span>
    );
  }
  if (c.estado === "pendiente") {
    return (
      <span title={textoCelda(c)} style={{ ...comun, color: T.navy, border: `1px dashed ${T.navy}66`, background: T.surface }}>
        {num(c.planificado, 1)}
      </span>
    );
  }
  return (
    <span
      title={textoCelda(c)}
      style={{
        ...comun,
        color: c.estado === "ok" ? T.crop : t.color,
        background: t.soft,
        fontWeight: c.estado === "ok" ? 500 : 700,
        fontStyle: simulado ? "italic" : undefined,
      }}
    >
      {c.estado === "no_regado" ? "0" : num(c.regado, 1)}
    </span>
  );
}

function Leyenda() {
  const items: { estado: EstadoCumplimiento; texto: string }[] = [
    { estado: "ok", texto: `dentro de ±${MARGEN_PCT}%` },
    { estado: "bajo", texto: "bajo plan" },
    { estado: "sobre", texto: "sobre plan" },
    { estado: "no_regado", texto: "sin regar" },
    { estado: "pendiente", texto: "planificado, por evaluar" },
  ];
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 16px", padding: "10px 14px", borderTop: `1px solid ${T.lineSoft}` }}>
      {items.map((x) => {
        const t = toneComparacion(x.estado);
        return (
          <span key={x.estado} style={{ display: "inline-flex", alignItems: "center", gap: 6, fontFamily: FONT_MONO, fontSize: 10, color: T.muted }}>
            <span
              style={{
                width: 12,
                height: 10,
                borderRadius: 2,
                background: x.estado === "pendiente" ? T.surface : t.soft,
                border: x.estado === "pendiente" ? `1px dashed ${T.navy}` : `1px solid ${t.color}55`,
              }}
            />
            {x.texto}
          </span>
        );
      })}
      <span style={{ fontFamily: FONT_MONO, fontSize: 10, color: T.muted }}>· valor = horas regadas · en cursiva: simulado</span>
    </div>
  );
}
