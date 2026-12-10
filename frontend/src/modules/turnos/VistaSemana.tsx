/**
 * Vista sencilla de Turnos: la semana como un tablero de turnos (personas en
 * filas, días en columnas, cada turno un bloque de color con su horario), al
 * estilo de las apps de turnos. En teléfono, la semana día por día.
 * Debajo, cómo va el mes de cada casetero (bono, noches, tardes, horas extra).
 * Los cambios usan los mismos datos que la planilla.
 */
import { Fragment, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { ChevronLeft, ChevronRight, FileDown, Lock, Moon, Sun, Sunset } from "lucide-react";
import type { TipoTurno, TurnosDatos, TurnosPersona } from "@/api";
import { FONT_DISPLAY, FONT_MONO, FONT_SANS, T } from "@/design/tokens";
import { isoHoy } from "@/lib/semana";
import { useEsMovil } from "@/lib/usePantalla";
import { aHora, diaSemana, disponible, fmtNum, heSugeridasMes, reglasEn, seMuestra, semanaIso, sumar, type DiaTurnos, type ResultadoTurnos } from "@/lib/turnos";
import { pesos } from "./comun";

const DIA_CORTO = ["lun", "mar", "mié", "jue", "vie", "sáb", "dom"];
const DIA_LARGO = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const TIPOS: TipoTurno[] = ["noche", "dia", "tarde"];

export const ESTILO_TURNO: Record<TipoTurno, { nombre: string; fondo: string; texto: string; borde: string; Icono: typeof Moon }> = {
  noche: { nombre: "Noche", fondo: T.navy, texto: "#FFFFFF", borde: T.navyDeep, Icono: Moon },
  dia: { nombre: "Turno día", fondo: T.cropSoft, texto: T.crop, borde: "#B9DCC5", Icono: Sun },
  tarde: { nombre: "Tarde", fondo: T.waterSoft, texto: T.water, borde: "#B5D2E8", Icono: Sunset },
};

export type CambioTurno = { fecha: string; t: TipoTurno; ids: string[] | undefined };
type Asignar = (cambios: CambioTurno[], que: string) => void;

export function VistaSemana({
  res,
  datos,
  soloLectura,
  alAsignar,
  alEntregar,
  alReabrir,
  lunes: lunesExterno,
  alLunes,
}: {
  res: ResultadoTurnos;
  datos: TurnosDatos;
  soloLectura: boolean;
  alAsignar: Asignar;
  /** PDF de la semana para mandar por WhatsApp; deja la semana entregada. */
  alEntregar: (lunes: string) => void;
  alReabrir: (lunes: string) => void;
  /** Semana pedida desde afuera (p. ej. al hacer clic en un aviso). */
  lunes?: string | null;
  alLunes?: (lunes: string) => void;
}) {
  const esMovil = useEsMovil();
  const semanas = res.semanas;
  const hoy = isoHoy();
  const [lunesPropio, setLunesPropio] = useState(() => semanas.find((l) => hoy >= l && hoy < sumar(l, 7)) ?? semanas[0]);
  const lunes = lunesExterno && semanas.includes(lunesExterno) ? lunesExterno : lunesPropio;
  const setLunes = (l: string) => {
    setLunesPropio(l);
    alLunes?.(l);
  };
  useEffect(() => {
    if (!semanas.includes(lunesPropio)) setLunesPropio(semanas.find((l) => hoy >= l && hoy < sumar(l, 7)) ?? semanas[0]);
  }, [semanas, lunesPropio, hoy]);

  const fechas = Array.from({ length: 7 }, (_, i) => sumar(lunes, i));
  const diaDe = useMemo(() => new Map(Object.entries(res.diaDe)), [res.diaDe]);
  const filaDe = new Map(res.filas.map((f) => [f.persona.id, f]));
  const nombre = (id: string) => datos.personas.find((p) => p.id === id)?.nombre ?? "?";

  // Caseteros siempre; los demás solo si esa semana hacen algún turno.
  const personas = res.filas.filter((fl) => seMuestra(fl, fechas)).map((fl) => fl.persona);
  const entregada = fechas.every((f) => diaDe.get(f)?.entregado);
  /** Entregada, pero después se cambió algo: el PDF que tiene la gente ya no sirve. */
  const cambiada =
    entregada && fechas.some((f) => TIPOS.some((t) => (datos.publicado?.[f]?.[t] ?? []).join() !== (diaDe.get(f)?.asignado[t] ?? []).join()));
  const entregar = () => {
    const sinCubrir = fechas.reduce((n, f) => n + faltan(diaDe.get(f)).length, 0);
    const avisos = fechas.reduce((n, f) => n + (diaDe.get(f)?.avisos.length ?? 0), 0);
    if (sinCubrir + avisos > 0) {
      const partes = [sinCubrir ? `${sinCubrir} ${sinCubrir === 1 ? "turno sin cubrir" : "turnos sin cubrir"}` : "", avisos ? `${avisos} ${avisos === 1 ? "aviso" : "avisos"}` : ""].filter(Boolean);
      if (!window.confirm(`La semana ${semanaIso(lunes)} tiene ${partes.join(" y ")}. ¿Entregarla igual?`)) return;
    }
    alEntregar(lunes);
  };
  const entregadaEn = (l: string) => Array.from({ length: 7 }, (_, k) => sumar(l, k)).every((f) => res.diaDe[f]?.entregado);

  const i = semanas.indexOf(lunes);
  const etiquetaSemana = `${Number(fechas[0].slice(8))} ${mesCorto(fechas[0])} – ${Number(fechas[6].slice(8))} ${mesCorto(fechas[6])}`;

  /** Cambia lo que hace una persona un día (un solo guardado, aunque toque dos turnos). */
  const cambiar = (f: string, p: TurnosPersona, valor: string) => {
    const d = diaDe.get(f);
    if (!d) return;
    const actual = TIPOS.find((t) => d.asignado[t].includes(p.id));
    const sinElla = (t: TipoTurno) => d.asignado[t].filter((x) => x !== p.id);
    const nom = (t: TipoTurno) => ESTILO_TURNO[t].nombre.toLowerCase();
    if (valor === "__auto") {
      const tipos = TIPOS.filter((t) => d.manual[t] && (d.asignado[t].includes(p.id) || t === actual));
      alAsignar(tipos.map((t) => ({ fecha: f, t, ids: undefined })), `${f}: ${tipos.map(nom).join(", ")} → automático`);
    } else if (valor === "__libre") {
      if (actual) alAsignar([{ fecha: f, t: actual, ids: sinElla(actual) }], `${f}: ${p.nombre} sale de ${nom(actual)}`);
    } else {
      const t = valor as TipoTurno;
      const cambios: CambioTurno[] = [];
      // Si estaba a mano en otro turno, sale de ahí (si era automático, el cálculo pone a otro).
      if (actual && actual !== t && d.manual[actual]) cambios.push({ fecha: f, t: actual, ids: sinElla(actual).length ? sinElla(actual) : undefined });
      cambios.push({ fecha: f, t, ids: [p.id] });
      alAsignar(cambios, `${f}: ${nom(t)} → ${p.nombre}`);
    }
  };

  const navegador = (
    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      <div style={{ display: "flex", alignItems: "center", border: `1px solid ${T.line}`, borderRadius: 4, background: T.surface }}>
        <button aria-label="Semana anterior" disabled={i <= 0} onClick={() => setLunes(semanas[i - 1])} style={flecha(i <= 0)}>
          <ChevronLeft size={16} />
        </button>
        <span style={{ fontFamily: FONT_SANS, fontSize: 13, fontWeight: 600, color: T.ink, minWidth: 140, textAlign: "center" }}>
          <span style={{ fontFamily: FONT_MONO, fontSize: 11, color: T.muted, fontWeight: 400 }}>sem {semanaIso(lunes)} · </span>
          {etiquetaSemana}
        </span>
        <button aria-label="Semana siguiente" disabled={i >= semanas.length - 1} onClick={() => setLunes(semanas[i + 1])} style={flecha(i >= semanas.length - 1)}>
          <ChevronRight size={16} />
        </button>
      </div>
      <div style={{ display: "flex", gap: 4 }}>
        {semanas.map((l) => (
          <button
            key={l}
            onClick={() => setLunes(l)}
            aria-pressed={l === lunes}
            title={entregadaEn(l) ? "semana entregada" : undefined}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              fontFamily: FONT_MONO,
              fontSize: 11,
              padding: "4px 9px",
              borderRadius: 999,
              border: `1px solid ${l === lunes ? T.navy : T.line}`,
              background: l === lunes ? T.navy : T.surface,
              color: l === lunes ? "#fff" : T.inkSoft,
              cursor: "pointer",
            }}
          >
            {entregadaEn(l) && <Lock size={10} />}
            {semanaIso(l)}
          </button>
        ))}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <button data-ayuda="turnos-pdf" onClick={entregar} style={cambiada ? { ...botonPdf, background: T.alert, borderColor: T.alert } : botonPdf}>
          <FileDown size={13} /> {cambiada ? "Entregar de nuevo (PDF)" : entregada ? "PDF semana" : "Entregar semana (PDF)"}
        </button>
        {entregada && (
          <>
            {cambiada ? (
              <span style={{ fontFamily: FONT_SANS, fontSize: 12, color: T.alert, fontWeight: 600 }}>cambió después de entregarla: hay que mandar el PDF otra vez</span>
            ) : (
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontFamily: FONT_MONO, fontSize: 11, color: T.crop }}>
                <Lock size={11} /> entregada
              </span>
            )}
            {!soloLectura && (
              <button onClick={() => alReabrir(lunes)} style={{ ...botonPdf, background: T.surface, color: T.inkSoft, borderColor: T.line }}>
                reabrir
              </button>
            )}
          </>
        )}
      </div>
      {!esMovil && (
        <div style={{ display: "flex", gap: 6, marginLeft: "auto", flexWrap: "wrap" }}>
          {TIPOS.map((t) => (
            <Ficha key={t} t={t} chica />
          ))}
          <span style={{ ...leyenda, color: T.muted }}>jornada</span>
          <span style={{ ...leyenda, color: T.muted, background: T.bgDeep }}>descanso</span>
        </div>
      )}
    </div>
  );

  return (
    <div data-ayuda="turnos-semana" style={{ display: "grid", gap: 12, paddingBottom: esMovil ? 56 : 0 }}>
      {navegador}
      {esMovil ? (
        <Agenda fechas={fechas} diaDe={diaDe} res={res} datos={datos} soloLectura={soloLectura} nombre={nombre} alAsignar={alAsignar} hoy={hoy} />
      ) : (
        <div style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 8, overflow: "hidden" }}>
          <div style={{ display: "grid", gridTemplateColumns: `190px repeat(7, minmax(112px, 1fr))`, overflowX: "auto" }}>
            {/* Encabezado: día y riego */}
            <div style={{ ...celdaBase, borderBottom: `1px solid ${T.line}`, background: T.bg }} />
            {fechas.map((f) => {
              const d = diaDe.get(f);
              const esHoy = f === hoy;
              const finde = d ? d.tipo !== "habil" : diaSemana(f) >= 5;
              return (
                <div
                  key={f}
                  style={{
                    ...celdaBase,
                    borderBottom: `1px solid ${T.line}`,
                    background: d?.tipo === "festivo" ? T.soilSoft : finde ? "#F4F6FA" : T.bg,
                    boxShadow: esHoy ? `inset 0 -3px 0 ${T.navy}` : undefined,
                    opacity: d ? 1 : 0.45,
                    padding: "8px 10px",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "baseline", gap: 6 }}>
                    <span style={{ fontFamily: FONT_SANS, fontSize: 12, color: T.muted }}>{DIA_CORTO[diaSemana(f)]}</span>
                    <span style={{ fontFamily: FONT_DISPLAY, fontSize: 17, fontWeight: 700, color: esHoy ? T.navy : T.ink }}>{Number(f.slice(8))}</span>
                    {esHoy && <span style={{ fontFamily: FONT_MONO, fontSize: 9.5, color: T.navy }}>hoy</span>}
                  </div>
                  {d?.festivo && <div style={{ fontFamily: FONT_SANS, fontSize: 10.5, color: T.soil, marginTop: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{d.festivo}</div>}
                  {d && <Riego d={d} />}
                </div>
              );
            })}

            {/* Turnos sin nadie */}
            {fechas.some((f) => faltan(diaDe.get(f)).length) && (
              <>
                <div style={{ ...celdaBase, ...celdaNombre, color: T.alert, fontWeight: 600 }}>Sin cubrir</div>
                {fechas.map((f) => {
                  const d = diaDe.get(f);
                  return (
                    <div key={f} style={{ ...celdaBase, padding: 5, display: "grid", gap: 4, alignContent: "start", background: T.alertSoft + "66" }}>
                      {faltan(d).map((t) => (
                        <ElegirPersona
                          key={t}
                          d={d!}
                          t={t}
                          datos={datos}
                          soloLectura={soloLectura}
                          alAsignar={alAsignar}
                          nombre={nombre}
                          contenido={
                            <div style={{ ...bloque, background: T.surface, border: `1.5px dashed ${T.alert}`, color: T.alert }}>
                              <div style={{ fontWeight: 600 }}>Falta {ESTILO_TURNO[t].nombre.toLowerCase()}</div>
                              <div style={{ fontFamily: FONT_MONO, fontSize: 10 }}>asignar ▾</div>
                            </div>
                          }
                        />
                      ))}
                    </div>
                  );
                })}
              </>
            )}

            {/* Una fila por persona */}
            {personas.map((p) => {
              const fl = filaDe.get(p.id);
              let n = 0;
              for (const f of res.fechas) {
                const a = fl?.celdas[f]?.actividad;
                if (a === "noche" || a === "dia" || a === "tarde") n++;
              }
              const nombreMes = MES_LARGO[Number(res.mes.slice(5)) - 1];
              const bono = res.pago.find((x) => x.persona.id === p.id)?.v.CX ?? 0;
              return (
                <Fragment key={p.id}>
                  <div style={{ ...celdaBase, ...celdaNombre }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                      <Avatar nombre={p.nombre} rotacion={p.rotacion} />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontFamily: FONT_SANS, fontSize: 13, fontWeight: 600, color: T.ink, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.nombre}</div>
                        <div style={{ fontFamily: FONT_MONO, fontSize: 10, color: T.muted }}>
                          {nombreMes}: {n} {n === 1 ? "turno" : "turnos"} · bono ${pesos(bono)}
                        </div>
                      </div>
                    </div>
                  </div>
                  {fechas.map((f) => {
                    const d = diaDe.get(f);
                    return (
                      <div key={f} style={{ ...celdaBase, padding: 5, background: d?.tipo === "festivo" ? "#FBF6EE" : d && d.tipo !== "habil" ? "#FAFBFD" : undefined }}>
                        {d ? <CeldaPersona d={d} p={p} reglas={datos.reglas} actividad={fl?.celdas[f]?.actividad ?? null} soloLectura={soloLectura} alCambiar={(v) => cambiar(f, p, v)} /> : null}
                      </div>
                    );
                  })}
                </Fragment>
              );
            })}
          </div>
        </div>
      )}
      <ResumenMes res={res} />
    </div>
  );
}

function faltan(d: DiaTurnos | undefined): TipoTurno[] {
  return d ? TIPOS.filter((t) => d.requerido[t] && !d.asignado[t].length) : [];
}

const MES_LARGO = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const mesCorto = (f: string) => ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"][Number(f.slice(5, 7)) - 1];

const celdaBase: CSSProperties = { borderRight: `1px solid ${T.lineSoft}`, borderBottom: `1px solid ${T.lineSoft}`, minHeight: 58, boxSizing: "border-box" };
const celdaNombre: CSSProperties = { padding: "8px 12px", display: "flex", alignItems: "center", fontFamily: FONT_SANS, fontSize: 12.5, position: "sticky", left: 0, background: T.surface, zIndex: 1 };
const bloque: CSSProperties = { borderRadius: 6, padding: "5px 8px", fontFamily: FONT_SANS, fontSize: 12, lineHeight: 1.3, boxSizing: "border-box", height: "100%", minHeight: 46 };
const leyenda: CSSProperties = { fontFamily: FONT_SANS, fontSize: 11, padding: "3px 8px", borderRadius: 4, border: `1px solid ${T.line}` };
const botonPdf: CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 5,
  fontFamily: FONT_SANS,
  fontSize: 12,
  fontWeight: 600,
  padding: "5px 10px",
  borderRadius: 4,
  border: `1px solid ${T.navy}`,
  background: T.navy,
  color: "#fff",
  cursor: "pointer",
};
const flecha = (off: boolean): CSSProperties => ({ border: "none", background: "none", cursor: off ? "default" : "pointer", color: off ? T.faint : T.inkSoft, padding: "6px 7px", display: "grid", placeItems: "center" });

function Avatar({ nombre, rotacion }: { nombre: string; rotacion: boolean }) {
  const partes = nombre.trim().split(/\s+/);
  const ini = ((partes[0]?.[0] ?? "") + (partes.length > 1 ? partes[partes.length - 1][0] : "")).toUpperCase();
  return (
    <span
      aria-hidden
      style={{
        width: 28,
        height: 28,
        flexShrink: 0,
        borderRadius: "50%",
        display: "grid",
        placeItems: "center",
        fontFamily: FONT_DISPLAY,
        fontSize: 10.5,
        fontWeight: 700,
        background: rotacion ? T.navySoft : T.bgDeep,
        color: rotacion ? T.navy : T.muted,
      }}
    >
      {ini}
    </span>
  );
}

/** Ficha de leyenda de un tipo de turno. */
function Ficha({ t, chica }: { t: TipoTurno; chica?: boolean }) {
  const e = ESTILO_TURNO[t];
  return (
    <span style={{ ...leyenda, display: "inline-flex", alignItems: "center", gap: 5, background: e.fondo, color: e.texto, borderColor: e.borde, fontSize: chica ? 11 : 12 }}>
      <e.Icono size={12} /> {e.nombre}
    </span>
  );
}

/** Riego del día calendario: horas y una barra de 00:00 a 24:00. */
function Riego({ d }: { d: DiaTurnos }) {
  const r = d.riego;
  if (r.inicio == null || r.fin == null) return <div style={{ fontFamily: FONT_MONO, fontSize: 10.5, color: T.faint, marginTop: 4 }}>sin riego</div>;
  const ini = 0;
  const fin = 1440;
  const pct = (m: number) => `${((Math.min(Math.max(m, ini), fin) - ini) / (fin - ini)) * 100}%`;
  const color = r.origen === "estimado" ? T.faint : T.water;
  return (
    <div style={{ marginTop: 4 }} title={`riego ${aHora(r.inicio)}–${aHora(r.fin)} · ${fmtNum(r.horas)} h`}>
      <div style={{ fontFamily: FONT_MONO, fontSize: 10.5, color: r.origen === "estimado" ? T.muted : T.water }}>
        riego {aHora(r.inicio)}–{aHora(r.fin)}
      </div>
      <div style={{ position: "relative", height: 4, borderRadius: 2, background: T.lineSoft, marginTop: 3 }}>
        <div style={{ position: "absolute", top: 0, bottom: 0, left: pct(r.inicio), width: `calc(${pct(r.fin)} - ${pct(r.inicio)})`, background: color, borderRadius: 2 }} />
        {[0, 480, 1320].map((m) => (
          <div key={m} style={{ position: "absolute", top: -1, bottom: -1, left: pct(m), width: 1, background: T.faint }} />
        ))}
      </div>
    </div>
  );
}

/** Horario de cada turno según las reglas vigentes ese día. */
function horario(t: TipoTurno, fecha: string, reglas: TurnosDatos["reglas"]): string {
  const R = reglasEn(reglas, fecha);
  if (t === "noche") return `${R.tardeFin} → ${R.nocheFin} ${DIA_CORTO[(diaSemana(fecha) + 1) % 7]}`;
  if (t === "dia") return `${R.diaInicio}–${R.diaFin}`;
  return `${R.tardeInicio}–${R.tardeFin}`;
}

function BloqueTurno({ t, d, reglas, manual }: { t: TipoTurno; d: DiaTurnos; reglas: TurnosDatos["reglas"]; manual?: boolean }) {
  const e = ESTILO_TURNO[t];
  const he = t === "tarde" ? d.heTarde : 0;
  return (
    <div style={{ ...bloque, background: e.fondo, color: e.texto, border: `1px solid ${e.borde}`, outline: manual ? `1.5px dashed ${T.soil}` : undefined, outlineOffset: 1 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 5, fontWeight: 600 }}>
        <e.Icono size={13} /> {e.nombre}
      </div>
      <div style={{ fontFamily: FONT_MONO, fontSize: 10.5, opacity: 0.9 }}>{horario(t, d.fecha, reglas)}</div>
      {he > 0 && (
        <div title="sugeridas: se anotan en la planilla final si se hacen" style={{ fontFamily: FONT_MONO, fontSize: 10, color: T.muted }}>
          +{fmtNum(he)} h extra sugeridas
        </div>
      )}
    </div>
  );
}

/** Lo que hace una persona un día; un select encima permite cambiarlo. */
function CeldaPersona({
  d,
  p,
  reglas,
  actividad,
  soloLectura,
  alCambiar,
}: {
  d: DiaTurnos;
  p: TurnosPersona;
  reglas: TurnosDatos["reglas"];
  actividad: string | null;
  soloLectura: boolean;
  alCambiar: (valor: string) => void;
}) {
  const ausencia = p.ausencias.find((a) => d.fecha >= a.desde && d.fecha <= a.hasta);
  const fuera = !disponible({ ...p, ausencias: [] }, d.fecha);
  const turno = TIPOS.find((t) => d.asignado[t].includes(p.id));
  const manual = turno ? d.manual[turno] : false;

  let contenido: ReactNode;
  if (fuera) contenido = null;
  else if (ausencia) contenido = <div style={{ ...bloque, background: `repeating-linear-gradient(135deg, ${T.bgDeep} 0 6px, ${T.bg} 6px 12px)`, color: T.muted, display: "grid", placeItems: "center", textAlign: "center" }}>{ausencia.motivo || "ausente"}</div>;
  else if (turno) contenido = <BloqueTurno t={turno} d={d} reglas={reglas} manual={manual} />;
  else if (actividad === "jornada") contenido = <div style={{ ...bloque, color: T.faint, fontSize: 11.5, display: "grid", alignContent: "center" }}>jornada</div>;
  else if (actividad === "descanso") contenido = <div style={{ ...bloque, color: T.muted, background: T.bgDeep, display: "grid", alignContent: "center" }}>descanso</div>;
  else contenido = <div style={{ ...bloque, color: T.faint, display: "grid", alignContent: "center" }}>libre</div>;

  if (soloLectura || fuera || ausencia) return <>{contenido}</>;
  const hayManual = TIPOS.some((t) => d.manual[t] && (d.asignado[t].includes(p.id) || t === turno));
  return (
    <div style={{ position: "relative", height: "100%" }} className="celda-turno">
      {contenido}
      <select
        aria-label={`${p.nombre}, ${d.fecha}`}
        value={turno ?? ""}
        onChange={(e) => alCambiar(e.target.value)}
        style={{ position: "absolute", inset: 0, opacity: 0, cursor: "pointer", width: "100%" }}
      >
        <option value="" disabled>
          {turno ? ESTILO_TURNO[turno].nombre : actividad === "jornada" ? "jornada" : actividad === "descanso" ? "descanso" : "libre"}
        </option>
        {TIPOS.filter((t) => t !== "dia" || d.tipo !== "habil").map((t) => (
          <option key={t} value={t}>
            {ESTILO_TURNO[t].nombre} {horario(t, d.fecha, reglas)}
          </option>
        ))}
        {turno && <option value="__libre">{d.tipo === "habil" ? "quitar del turno (vuelve a la jornada)" : "quitar del turno"}</option>}
        {hayManual && <option value="__auto">volver a lo automático</option>}
      </select>
    </div>
  );
}

/** Elegir quién hace un turno que quedó sin nadie (o cambiarlo, en la agenda). */
function ElegirPersona({
  d,
  t,
  datos,
  soloLectura,
  alAsignar,
  nombre,
  contenido,
}: {
  d: DiaTurnos;
  t: TipoTurno;
  datos: TurnosDatos;
  soloLectura: boolean;
  alAsignar: Asignar;
  nombre: (id: string) => string;
  contenido: ReactNode;
}) {
  if (soloLectura) return <>{contenido}</>;
  const libres = datos.personas.filter((p) => disponible(p, d.fecha));
  const ids = d.asignado[t];
  return (
    <div style={{ position: "relative" }}>
      {contenido}
      <select
        aria-label={`${ESTILO_TURNO[t].nombre} del ${d.fecha}`}
        value={d.manual[t] ? (ids[0] ?? "__nadie") : ""}
        onChange={(e) => {
          const v = e.target.value;
          const nuevo = v === "" ? undefined : v === "__nadie" ? [] : [v];
          alAsignar([{ fecha: d.fecha, t, ids: nuevo }], `${d.fecha}: ${ESTILO_TURNO[t].nombre.toLowerCase()} → ${nuevo === undefined ? "automático" : nuevo.length ? nombre(nuevo[0]) : "nadie"}`);
        }}
        style={{ position: "absolute", inset: 0, opacity: 0, cursor: "pointer", width: "100%" }}
      >
        <option value="">automático</option>
        <optgroup label="caseteros">
          {libres.filter((p) => p.rotacion).map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre}
            </option>
          ))}
        </optgroup>
        <optgroup label="otros">
          {libres.filter((p) => !p.rotacion).map((p) => (
            <option key={p.id} value={p.id}>
              {p.nombre}
            </option>
          ))}
        </optgroup>
        <option value="__nadie">nadie</option>
      </select>
    </div>
  );
}

/** En teléfono: la semana día por día, con quién hace cada turno. */
function Agenda({
  fechas,
  diaDe,
  res,
  datos,
  soloLectura,
  nombre,
  alAsignar,
  hoy,
}: {
  fechas: string[];
  diaDe: Map<string, DiaTurnos>;
  res: ResultadoTurnos;
  datos: TurnosDatos;
  soloLectura: boolean;
  nombre: (id: string) => string;
  alAsignar: Asignar;
  hoy: string;
}) {
  return (
    <div style={{ display: "grid", gap: 10 }}>
      {fechas.map((f) => {
        const d = diaDe.get(f);
        if (!d) return null;
        const tipos = TIPOS.filter((t) => d.requerido[t] || d.asignado[t].length);
        return (
          <div key={f} style={{ background: T.surface, border: `1px solid ${f === hoy ? T.navy : T.line}`, borderRadius: 8, padding: 12 }}>
            <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
              <span style={{ fontFamily: FONT_DISPLAY, fontSize: 15, fontWeight: 700, color: T.ink }}>
                {DIA_LARGO[diaSemana(f)]} {Number(f.slice(8))}
              </span>
              {f === hoy && <span style={{ fontFamily: FONT_MONO, fontSize: 11, color: T.navy }}>hoy</span>}
              {d.festivo && <span style={{ fontFamily: FONT_SANS, fontSize: 12, color: T.soil }}>{d.festivo}</span>}
            </div>
            <Riego d={d} />
            <div style={{ display: "grid", gap: 6, marginTop: 10 }}>
              {tipos.length === 0 && <div style={{ fontFamily: FONT_SANS, fontSize: 13, color: T.muted }}>{d.tipo === "habil" ? "Solo jornada, sin turnos" : "Sin turnos"}</div>}
              {tipos.map((t) => {
                const e = ESTILO_TURNO[t];
                const ids = d.asignado[t];
                const falta = !ids.length;
                return (
                  <ElegirPersona
                    key={t}
                    d={d}
                    t={t}
                    datos={datos}
                    soloLectura={soloLectura}
                    alAsignar={alAsignar}
                    nombre={nombre}
                    contenido={
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 10,
                          padding: "10px 12px",
                          borderRadius: 8,
                          background: falta ? T.alertSoft : e.fondo,
                          color: falta ? T.alert : e.texto,
                          border: falta ? `1.5px dashed ${T.alert}` : `1px solid ${e.borde}`,
                          fontFamily: FONT_SANS,
                          fontSize: 14,
                        }}
                      >
                        <e.Icono size={18} />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontWeight: 600 }}>{falta ? `Falta ${e.nombre.toLowerCase()}` : ids.map(nombre).join(" + ")}</div>
                          <div style={{ fontFamily: FONT_MONO, fontSize: 11, opacity: 0.9 }}>
                            {e.nombre} {horario(t, f, datos.reglas)}
                            {t === "tarde" && d.heTarde > 0 ? ` · +${fmtNum(d.heTarde)} h extra sugeridas` : ""}
                          </div>
                        </div>
                        {!soloLectura && <span style={{ fontFamily: FONT_MONO, fontSize: 11, opacity: 0.8 }}>cambiar ▾</span>}
                      </div>
                    }
                  />
                );
              })}
            </div>
            <Resto f={f} res={res} />
          </div>
        );
      })}
    </div>
  );
}

/** En la agenda: quién está de jornada, de descanso o ausente ese día. */
function Resto({ f, res }: { f: string; res: ResultadoTurnos }) {
  const corto = (n: string) => n.trim().split(/\s+/)[0];
  const grupos: [string, string[]][] = [
    ["jornada", []],
    ["descanso", []],
    ["ausentes", []],
  ];
  for (const fl of res.filas) {
    const p = fl.persona;
    const aus = p.ausencias.find((a) => f >= a.desde && f <= a.hasta);
    if (aus && disponible({ ...p, ausencias: [] }, f)) grupos[2][1].push(`${corto(p.nombre)} (${aus.motivo || "ausente"})`);
    else if (fl.celdas[f]?.actividad === "jornada") grupos[0][1].push(corto(p.nombre));
    else if (fl.celdas[f]?.actividad === "descanso") grupos[1][1].push(corto(p.nombre));
  }
  const hay = grupos.filter(([, l]) => l.length);
  if (!hay.length) return null;
  return (
    <div style={{ display: "grid", gap: 3, marginTop: 10, fontFamily: FONT_SANS, fontSize: 12.5, color: T.inkSoft }}>
      {hay.map(([k, l]) => (
        <div key={k}>
          <span style={{ fontFamily: FONT_MONO, fontSize: 11, color: k === "descanso" ? T.muted : k === "ausentes" ? T.alert : T.faint }}>{k}</span> {l.join(", ")}
        </div>
      ))}
    </div>
  );
}

/** Cómo va el mes de cada casetero: barra del bono para ver si está parejo. */
function ResumenMes({ res }: { res: ResultadoTurnos }) {
  const filas = res.pago
    .filter((p) => p.persona.rotacion || p.v.CO + p.v.CP > 0)
    .map((p) => {
      const fl = res.filas.find((f) => f.persona.id === p.persona.id);
      const n = { noche: 0, dia: 0, tarde: 0 };
      for (const f of res.fechas) {
        const a = fl?.celdas[f]?.actividad;
        if (a === "noche" || a === "dia" || a === "tarde") n[a]++;
      }
      return { p, n, sug: fl ? heSugeridasMes(fl, res.mes).total : 0 };
    });
  const max = Math.max(1, ...filas.map((x) => x.p.v.CX));
  return (
    <div data-ayuda="turnos-resumen" style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 8, padding: "12px 14px" }}>
      <div style={{ fontFamily: FONT_DISPLAY, fontSize: 13, fontWeight: 700, color: T.ink, marginBottom: 8 }}>
        {MES_LARGO[Number(res.mes.slice(5)) - 1][0].toUpperCase() + MES_LARGO[Number(res.mes.slice(5)) - 1].slice(1)} por persona · bono de turnos
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(110px, 170px) 1fr auto", columnGap: 12, rowGap: 8, alignItems: "center" }}>
        {filas.map(({ p, n, sug }) => (
          <Fragment key={p.persona.id}>
            <div style={{ fontFamily: FONT_SANS, fontSize: 13, color: T.ink, fontWeight: 500, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.persona.nombre}</div>
            <div>
              <div style={{ height: 10, borderRadius: 5, background: T.lineSoft, overflow: "hidden" }}>
                <div style={{ width: `${(p.v.CX / max) * 100}%`, height: "100%", background: T.crop, borderRadius: 5 }} />
              </div>
              <div style={{ display: "flex", gap: 10, marginTop: 4, fontFamily: FONT_MONO, fontSize: 10.5, color: T.muted, flexWrap: "wrap" }}>
                {TIPOS.map((t) => (
                  <span key={t} style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
                    {(() => {
                      const I = ESTILO_TURNO[t].Icono;
                      return <I size={11} />;
                    })()}
                    {n[t]} {t === "noche" ? (n[t] === 1 ? "noche" : "noches") : t === "dia" ? "turno día" : n[t] === 1 ? "tarde" : "tardes"}
                  </span>
                ))}
                {p.v.CT > 0 && <span>{fmtNum(p.v.CT)} h extra</span>}
                {sug > 0 && <span title="sugeridas por las reglas; se anotan en la planilla final si se hacen">{fmtNum(sug)} h extra sugeridas</span>}
              </div>
            </div>
            <div style={{ fontFamily: FONT_MONO, fontSize: 13, fontWeight: 600, color: T.ink, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>$ {pesos(p.v.CX)}</div>
          </Fragment>
        ))}
      </div>
    </div>
  );
}
