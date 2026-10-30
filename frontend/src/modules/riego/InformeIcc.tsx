/**
 * Informes del ICC: subir el `.xls` que se baja del controlador, ver lo que
 * se ha cargado (y deshacerlo), y el detalle que no cabe en la tabla de
 * cumplimiento — cortes y caudal por bloque y día.
 */
import { useMemo, useRef, useState } from "react";
import { Upload } from "lucide-react";
import { FONT_MONO, FONT_SANS, T } from "@/design/tokens";
import { CodigoBloque, Section } from "@/design/primitives";
import { m, useReducedMotion } from "motion/react";
import { api } from "@/api";
import type { CargaIcc, ResultadoCargaIcc, RiegoIccDia } from "@/api";
import { useAuth } from "@/context/AuthProvider";
import { useAsync } from "@/lib/useAsync";
import { num } from "@/lib/formatoResumen";
import { etiquetaDiaCorta, type Semana } from "@/lib/semana";

/** Desviación de caudal (en %, hacia cualquier lado) desde la que se destaca. */
const UMBRAL_CAUDAL_PCT = 15;

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

/** "2026-07-09T22:21:18" -> "9 jul 22:21" (hora del fundo, tal como viene en el informe). */
function fechaHora(ts: string | null): string {
  if (!ts) return "—";
  return `${Number(ts.slice(8, 10))} ${MESES[Number(ts.slice(5, 7)) - 1]} ${ts.slice(11, 16)}`;
}

const th: React.CSSProperties = {
  fontFamily: FONT_MONO,
  fontSize: 11,
  fontWeight: 500,
  color: T.muted,
  textAlign: "right",
  padding: "7px 9px",
  borderBottom: `1px solid ${T.lineSoft}`,
  whiteSpace: "nowrap",
};
const td: React.CSSProperties = {
  fontFamily: FONT_MONO,
  fontSize: 12,
  color: T.inkSoft,
  textAlign: "right",
  padding: "6px 9px",
  borderBottom: `1px solid ${T.lineSoft}`,
  fontVariantNumeric: "tabular-nums",
  whiteSpace: "nowrap",
};
const izq: React.CSSProperties = { textAlign: "left" };

const boton: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  fontFamily: FONT_SANS,
  fontSize: 12.5,
  fontWeight: 600,
  color: "#fff",
  background: T.navy,
  border: "none",
  borderRadius: 5,
  padding: "7px 12px",
  cursor: "pointer",
};
const botonSuave: React.CSSProperties = {
  fontFamily: FONT_SANS,
  fontSize: 12,
  color: T.navy,
  background: "transparent",
  border: `1px solid ${T.line}`,
  borderRadius: 4,
  padding: "3px 9px",
  cursor: "pointer",
};

function requiereAtencion(d: RiegoIccDia): boolean {
  const fuera = (p: number | null) => p != null && Math.abs(p) >= UMBRAL_CAUDAL_PCT;
  return d.sinCierre || d.cortes > 0 || (d.pendienteMin ?? 0) > 0 || fuera(d.desvCaudalPct) || fuera(d.desvCaudalBloquePct);
}

/** Estado de la carga de informes. Vive en la pantalla para que el botón esté arriba y el historial más abajo. */
export function useCargaIcc(campoId: string, onCambio: () => void) {
  const { usuario } = useAuth();
  // Misma regla que el backend: administrador, o administrador de campo en sus campos.
  const puedeCargar =
    usuario?.rol === "admin" || (usuario?.rol === "admin_campo" && usuario.camposAsignados.includes(campoId));

  const [version, setVersion] = useState(0);
  const [subiendo, setSubiendo] = useState(false);
  const [resultado, setResultado] = useState<ResultadoCargaIcc | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refrescar = () => {
    setVersion((v) => v + 1);
    onCambio();
  };

  async function subir(archivo: File | undefined) {
    if (!archivo) return;
    setSubiendo(true);
    setError(null);
    setResultado(null);
    try {
      setResultado(await api.cargarInformeIcc(campoId, archivo));
      refrescar();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSubiendo(false);
    }
  }

  async function deshacer(c: CargaIcc) {
    if (!window.confirm(`¿Deshacer la carga de "${c.nombreArchivo}"? El riego vuelve a como estaba antes de subirla.`)) return;
    setError(null);
    setResultado(null);
    try {
      await api.deshacerCargaIcc(campoId, c.id);
      refrescar();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return { puedeCargar, version, subiendo, resultado, error, subir, deshacer };
}
export type CargaIccEstado = ReturnType<typeof useCargaIcc>;

/** Botón «Cargar informe» (solo si el usuario puede). Abre el selector de archivos. */
export function BotonCargarIcc({ carga, etiqueta = "Archivo del informe ICC" }: { carga: CargaIccEstado; etiqueta?: string }) {
  const entrada = useRef<HTMLInputElement>(null);
  if (!carga.puedeCargar) return null;
  return (
    <>
      <input
        ref={entrada}
        type="file"
        accept=".xls,.xlsx,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        aria-label={etiqueta}
        style={{ display: "none" }}
        onChange={(e) => {
          const archivo = e.target.files?.[0];
          e.target.value = ""; // permite volver a elegir el mismo archivo
          void carga.subir(archivo);
        }}
      />
      <button type="button" style={{ ...boton, opacity: carga.subiendo ? 0.6 : 1 }} disabled={carga.subiendo} onClick={() => entrada.current?.click()}>
        <Upload size={14} aria-hidden />
        {carga.subiendo ? "Cargando…" : "Cargar informe ICC"}
      </button>
    </>
  );
}

/** Lo que pasó con la última carga: el error, o el resultado con sus avisos. */
export function AvisoCargaIcc({ carga }: { carga: CargaIccEstado }) {
  const reducir = useReducedMotion();
  const entrada = reducir ? {} : { initial: { opacity: 0, y: -6 }, animate: { opacity: 1, y: 0 }, transition: { duration: 0.2, ease: "easeOut" as const } };
  if (carga.error) {
    return (
      <m.div
        {...entrada}
        role="alert"
        style={{ padding: "10px 14px", fontFamily: FONT_SANS, fontSize: 13, color: T.alert, background: T.alertSoft, borderRadius: 6 }}
      >
        {carga.error}
      </m.div>
    );
  }
  if (!carga.resultado) return null;
  return (
    <m.div {...entrada} style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 6 }}>
      <ResultadoCarga r={carga.resultado} />
    </m.div>
  );
}

/** Informes ya cargados y el botón para subir otro. No depende de la semana: su tamaño no se mueve al navegar. */
export function HistorialIcc({ campoId, carga }: { campoId: string; carga: CargaIccEstado }) {
  const { puedeCargar, version, deshacer } = carga;
  const cargasQ = useAsync(() => api.cargasIcc(campoId), [campoId, version]);
  const cargas = cargasQ.data ?? [];

  return (
      <Section
        title="Cargar informes del ICC"
        flush
        right={puedeCargar ? <BotonCargarIcc carga={carga} /> : undefined}
      >
        <AvisoCargaIcc carga={carga} />
        {cargas.length === 0 ? (
          <div style={{ padding: "14px", fontFamily: FONT_SANS, fontSize: 13, color: cargasQ.error ? T.alert : T.muted }}>
            {cargasQ.error ? `No se pudieron leer los informes: ${cargasQ.error.message}` : cargasQ.loading ? "Cargando…" : "Sin informes cargados."}
          </div>
        ) : (
          <div className="tabla-desliza" style={{ overflowX: "auto" }}>
            <table style={{ borderCollapse: "collapse", width: "100%" }}>
              <thead>
                <tr>
                  <th style={{ ...th, ...izq }}>Archivo</th>
                  <th style={{ ...th, ...izq }}>Período</th>
                  <th style={th}>Eventos</th>
                  <th style={th}>Nuevos</th>
                  <th style={{ ...th, ...izq }}>Cargado</th>
                  {puedeCargar && <th style={th} />}
                </tr>
              </thead>
              <tbody>
                {cargas.map((c) => (
                  <tr key={c.id}>
                    <td style={{ ...td, ...izq, color: T.ink, maxWidth: 280, overflow: "hidden", textOverflow: "ellipsis" }} title={c.nombreArchivo}>
                      {c.nombreArchivo}
                    </td>
                    <td style={{ ...td, ...izq }}>
                      {fechaHora(c.desde)} – {fechaHora(c.hasta)}
                    </td>
                    <td style={{ ...td, color: c.topeAlcanzado ? T.alert : td.color }}>{c.filas.toLocaleString("es-CL")}</td>
                    <td style={td}>{c.eventosNuevos.toLocaleString("es-CL")}</td>
                    <td style={{ ...td, ...izq }}>
                      {fechaHora(aHoraLocal(c.cargadoEn))}
                      {c.cargadoPor ? ` · ${c.cargadoPor}` : ""}
                    </td>
                    {puedeCargar && (
                      <td style={td}>
                        <button type="button" style={botonSuave} onClick={() => deshacer(c)}>
                          Deshacer
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>
  );
}

/**
 * Cortes y caudal del ICC de la semana. Va DEBAJO de la tabla de la semana: crece
 * y se achica según la semana (de 2 a 90 filas), y si estuviera arriba del
 * selector de semana lo empujaría y no dejaría retroceder.
 */
export function CortesCaudalIcc({ campoId, semana, carga }: { campoId: string; semana: Semana; carga: CargaIccEstado }) {
  const { version } = carga;
  const [soloAtencion, setSoloAtencion] = useState(true);
  const diasQ = useAsync(
    () => api.riegoIccDias(campoId, semana.dias[0], semana.dias[6]),
    [campoId, semana.lunes, version],
  );
  const dias = diasQ.data ?? [];
  const visibles = useMemo(() => (soloAtencion ? dias.filter(requiereAtencion) : dias), [dias, soloAtencion]);
  if (dias.length === 0) return null;

  return (
        <Section
          title="Cortes y caudal según el ICC"
          flush
          right={
            <div style={{ display: "flex", gap: 6 }}>
              {(
                [
                  [true, "Con desviación"],
                  [false, "Todos"],
                ] as const
              ).map(([valor, texto]) => (
                <button
                  key={texto}
                  type="button"
                  aria-pressed={soloAtencion === valor}
                  onClick={() => setSoloAtencion(valor)}
                  style={{
                    ...botonSuave,
                    color: soloAtencion === valor ? "#fff" : T.navy,
                    background: soloAtencion === valor ? T.navy : "transparent",
                    borderColor: soloAtencion === valor ? T.navy : T.line,
                  }}
                >
                  {texto} {valor ? dias.filter(requiereAtencion).length : dias.length}
                </button>
              ))}
            </div>
          }
        >
          {visibles.length === 0 ? (
            <div style={{ padding: "14px", fontFamily: FONT_SANS, fontSize: 13, color: T.muted }}>Sin cortes ni desviaciones de caudal esta semana.</div>
          ) : (
            <div className="tabla-desliza" style={{ overflow: "auto", maxHeight: 420, opacity: diasQ.loading ? 0.55 : 1 }}>
              <table style={{ borderCollapse: "collapse", width: "100%" }}>
                <thead style={{ position: "sticky", top: 0, background: T.surface, zIndex: 1 }}>
                  <tr>
                    <th style={{ ...th, ...izq }}>Bloque</th>
                    <th style={{ ...th, ...izq }}>Día</th>
                    <th style={th}>Horas</th>
                    <th style={th}>Contador</th>
                    <th style={th}>Sin regar</th>
                    <th style={th}>Cortes</th>
                    <th style={th}>Caudal m³/h</th>
                    <th style={th}>Esperado ICC</th>
                    <th style={th}>Desv.</th>
                    <th style={th}>Caudal bloque</th>
                    <th style={th}>Desv.</th>
                  </tr>
                </thead>
                <tbody>
                  {visibles.map((d) => {
                    const dia = etiquetaDiaCorta(d.fecha);
                    return (
                      <tr key={`${d.bloqueId}|${d.fecha}`}>
                        <td style={{ ...td, ...izq }}>
                          <CodigoBloque codigo={d.bloqueId} />
                        </td>
                        <td style={{ ...td, ...izq }}>
                          {dia.dia} {dia.num}
                        </td>
                        <td style={{ ...td, color: T.ink }}>{d.horasRegadas == null ? (d.sinCierre ? "sin cierre" : "—") : num(d.horasRegadas, 2)}</td>
                        <td style={td}>{d.horasContador == null ? "—" : num(d.horasContador, 2)}</td>
                        <td style={{ ...td, color: (d.pendienteMin ?? 0) > 0 ? T.alert : td.color }}>
                          {d.pendienteMin == null ? "—" : d.pendienteMin > 0 ? `${d.pendienteMin} min` : "0"}
                        </td>
                        <td style={{ ...td, color: d.cortes > 0 ? T.alert : td.color }}>{d.cortes}</td>
                        <td style={{ ...td, color: T.ink }}>{d.caudalM3h ? num(d.caudalM3h, 1) : "—"}</td>
                        <td style={td}>{d.flujoEsperadoM3h ? num(d.flujoEsperadoM3h, 1) : "—"}</td>
                        <Desviacion pct={d.desvCaudalPct} />
                        <td style={td}>{d.caudalBloqueM3h ? num(d.caudalBloqueM3h, 1) : "—"}</td>
                        <Desviacion pct={d.desvCaudalBloquePct} />
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Section>
  );
}

/**
 * Control de heladas de la semana: lo que el ICC activó solo (programas con "HELADA" en el
 * nombre). Es aparte del riego: no se planifica ni cuenta para el cumplimiento de los bloques.
 */
export function ControlHeladas({ campoId, semana, carga }: { campoId: string; semana: Semana; carga: CargaIccEstado }) {
  const { version } = carga;
  const heladasQ = useAsync(() => api.heladasIcc(campoId, semana.dias[0], semana.dias[6]), [campoId, semana.lunes, version]);
  const acts = heladasQ.data?.activaciones ?? [];
  const horas = acts.reduce((t, a) => t + (a.horas ?? 0), 0);

  return (
    <Section
      title="Control heladas"
      flush
      right={
        acts.length > 0 ? (
          <span style={{ fontFamily: FONT_MONO, fontSize: 10.5, color: T.muted }}>
            {acts.length} {acts.length === 1 ? "activación" : "activaciones"} · {num(horas, 1)} h
          </span>
        ) : undefined
      }
    >
      {acts.length === 0 ? (
        <div style={{ padding: "14px", fontFamily: FONT_SANS, fontSize: 13, color: heladasQ.error ? T.alert : T.muted }}>
          {heladasQ.error ? `No se pudo leer el control de heladas: ${heladasQ.error.message}` : heladasQ.loading ? "Cargando…" : "Sin activaciones esta semana."}
        </div>
      ) : (
        <div className="tabla-desliza" style={{ overflowX: "auto", opacity: heladasQ.loading ? 0.55 : 1 }}>
          <table style={{ borderCollapse: "collapse", width: "100%" }}>
            <thead>
              <tr>
                <th style={{ ...th, ...izq }}>Día</th>
                <th style={{ ...th, ...izq }}>Programa</th>
                <th style={th}>Inicio</th>
                <th style={th}>Fin</th>
                <th style={th}>Horas</th>
                <th style={th}>Caudal m³/h</th>
                <th style={{ ...th, ...izq }}>Estado</th>
              </tr>
            </thead>
            <tbody>
              {acts.map((a, i) => {
                const dia = a.jornada ? etiquetaDiaCorta(a.jornada) : null;
                const abierta = a.cierre !== "cerrado";
                return (
                  <tr key={`${a.programa}|${a.inicio}|${i}`}>
                    <td style={{ ...td, ...izq }}>{dia ? `${dia.dia} ${dia.num}` : "—"}</td>
                    <td style={{ ...td, ...izq, color: T.ink }}>{a.programa}</td>
                    <td style={td}>{a.inicio ? a.inicio.slice(11, 16) : "—"}</td>
                    <td style={td}>{a.fin ? a.fin.slice(11, 16) : "—"}</td>
                    <td style={{ ...td, color: T.ink }}>{a.horas == null ? "—" : num(a.horas, 1)}</td>
                    <td style={td}>{a.caudalM3h ? num(a.caudalM3h, 1) : "—"}</td>
                    <td style={{ ...td, ...izq, color: abierta ? T.alert : td.color }}>
                      {a.cierre === "cerrado" ? "cerrada" : a.cierre === "sin_cierre" ? "sin cierre" : "sin inicio"}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

function Desviacion({ pct }: { pct: number | null }) {
  if (pct == null) return <td style={td}>—</td>;
  const fuera = Math.abs(pct) >= UMBRAL_CAUDAL_PCT;
  return (
    <td style={{ ...td, color: fuera ? T.alert : T.inkSoft, fontWeight: fuera ? 600 : 400 }}>
      {pct > 0 ? "+" : ""}
      {num(pct, 1)} %
    </td>
  );
}

const plural = (n: number, palabra: string) => `${n.toLocaleString("es-CL")} ${palabra}${n === 1 ? "" : "s"}`;

function ResultadoCarga({ r }: { r: ResultadoCargaIcc }) {
  const partes = [
    r.yaCargado ? "Este archivo ya estaba cargado" : `${r.eventosNuevos.toLocaleString("es-CL")} eventos nuevos de ${r.filas.toLocaleString("es-CL")}`,
    `${fechaHora(r.desde)} – ${fechaHora(r.hasta)}`,
    `${r.bloquesConRiego} bloques en ${r.diasConRiego} ${r.diasConRiego === 1 ? "día" : "días"}`,
    `${num(r.horasRegadas, 1)} h regadas`,
  ];
  const avisos = [
    r.topeAlcanzado && "El archivo trae 10.000 filas, el máximo que exporta el ICC: puede venir incompleto. Conviene bajar un período más corto.",
    r.riegosSinCierre > 0 && `${plural(r.riegosSinCierre, "riego")} sin cierre: se completan al cargar el informe siguiente.`,
    r.fallas > 0 && `${plural(r.fallas, "evento")} de falla de comunicación.`,
    r.noClasificados > 0 && `${plural(r.noClasificados, "evento")} de programas que no se reconocen.`,
  ].filter((a): a is string => !!a);
  return (
    <div role="status" style={{ padding: "10px 14px", borderBottom: `1px solid ${T.lineSoft}`, fontFamily: FONT_SANS, fontSize: 13, color: T.ink }}>
      <div>
        <strong style={{ fontWeight: 600 }}>{r.nombreArchivo}</strong> · {partes.join(" · ")}
      </div>
      {avisos.map((a) => (
        <div key={a} style={{ marginTop: 4, color: T.alert }}>
          {a}
        </div>
      ))}
    </div>
  );
}

/** Instante ISO (UTC) -> texto `YYYY-MM-DDTHH:MM` en la hora del navegador, para `fechaHora`. */
function aHoraLocal(iso: string): string {
  const d = new Date(iso);
  const dos = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}T${dos(d.getHours())}:${dos(d.getMinutes())}`;
}
