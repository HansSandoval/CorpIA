/**
 * Turnos del personal de riego: una sola hoja por mes, con dos maneras de verla.
 * - «Sencilla» (`VistaSemana`): la semana como tablero de turnos, para leer de un vistazo.
 * - «Planilla»: lo de abajo.
 * - Arriba, por día: el riego (de la planificación o la programación diaria guardada) y quién hace la
 *   noche, el turno día y la tarde. La app lo propone; todo se cambia a mano.
 * - Al medio, la planilla por persona y día como «NOVIEMBRE 26»: turno 12.000,
 *   turno 5.500 y horas extra.
 * - Abajo, el pago del mes (columnas CS–DN).
 * Reglas en `@/lib/turnos`; acuerdo en el documento «Turnos de riego».
 */
import { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, Download, Undo2, X } from "lucide-react";
import { api } from "@/api";
import type { TipoTurno, TurnosDatos } from "@/api";
import { Section, Stack } from "@/design/primitives";
import { FONT_DISPLAY, FONT_MONO, FONT_SANS, T } from "@/design/tokens";
import { Shell } from "@/layout/Shell";
import { useAuth } from "@/context/AuthProvider";
import { useCampo } from "@/context/CampoProvider";
import { useAsync } from "@/lib/useAsync";
import { ColaGuardado, ordenado } from "@/lib/colaGuardado";
import { useReintentos } from "@/lib/useReintentos";
import { isoHoy } from "@/lib/semana";
import { avisarFalloDescarga } from "@/lib/falloDescarga";
import {
  NOMBRE_TURNO,
  aHora,
  calcularTurnos,
  diaSemana,
  fmtNum,
  heSugeridasMes,
  turnosIniciales,
  lunesDe,
  mesAnterior,
  mesSiguiente,
  rangoCalculo,
  reglasEn,
  riegoDesdeHoras,
  seMuestra,
  semanaIso,
  sumar,
  type DiaTurnos,
  type ResultadoTurnos,
} from "@/lib/turnos";
import { PanelPersonas, PanelReglas } from "./AjustesTurnos";
import { PagoTurnos } from "./PagoTurnos";
import { Boton, CeldaEditable, Panel, campoTexto, leerDecimal, num, pesos, td, th } from "./comun";
import { VistaSemana, type CambioTurno } from "./VistaSemana";

const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const LETRA_DIA = ["lu", "ma", "mi", "ju", "vi", "sá", "do"];
const SUB = 25; // ancho de cada subcolumna (12.000 · 5.500 · HE)
const ANCHO_NOMBRE = 150;

const TINTE: Record<string, string> = { noche: T.navySoft, tarde: T.waterSoft, dia: T.cropSoft, descanso: T.bgDeep };
const CLAVE_VISTA = "corpia.turnos.vista";
type Vista = "sencilla" | "planilla";

export function Turnos() {
  const { campoId, campo } = useCampo();
  // Por ahora todos los roles editan Turnos (también auditor); el servidor lo permite igual.
  const soloLectura = false;
  const { usuario } = useAuth();
  const [mes, setMes] = useState(() => isoHoy().slice(0, 7));
  const [datos, setDatos] = useState<TurnosDatos | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** Otra persona guardó antes: se cargó lo suyo y hay que avisarlo. */
  const [aviso, setAviso] = useState<string | null>(null);
  const [panel, setPanel] = useState<null | "personas" | "reglas">(null);
  const [riegoEnEdicion, setRiegoEnEdicion] = useState<DiaTurnos | null>(null);
  const [verAvisos, setVerAvisos] = useState(false);
  /** Semana que muestra la vista sencilla (null = la de hoy). */
  const [lunesVista, setLunesVista] = useState<string | null>(null);
  /** El último cambio de turnos: lo de antes, para mostrar qué más movió y poder deshacerlo. */
  const [ultimo, setUltimo] = useState<{
    antes: ResultadoTurnos;
    turnosAntes: TurnosDatos["turnos"];
    propuestaAntes: TurnosDatos["propuesta"];
    que: string;
    tocados: Set<string>;
  } | null>(null);
  const irAMes = (m: string) => {
    setMes(m);
    setLunesVista(null);
    setUltimo(null);
  };
  const [vista, setVista] = useState<Vista>(() => (localStorage.getItem(CLAVE_VISTA) === "planilla" ? "planilla" : "sencilla"));
  const elegirVista = (v: Vista) => {
    setVista(v);
    localStorage.setItem(CLAVE_VISTA, v);
  };

  const qd = useAsync(() => api.turnos(campoId), [campoId]);
  const cola = useMemo(
    () =>
      new ColaGuardado<TurnosDatos>({
        enviar: async (_clave, d, version) => (await api.guardarTurnos(campoId, { ...d, version })).version,
        leer: async () => {
          const d = await api.turnos(campoId);
          return { dato: d.personas ? d : turnosIniciales(), version: d.version };
        },
        igual: (a, b) => ordenado({ ...a, version: undefined }) === ordenado({ ...b, version: undefined }),
        alGuardar: () => setError(null),
        alChocar: (_clave, d) => {
          setDatos(d);
          setUltimo(null);
          setError(null);
          setPanel(null); // sus datos son de antes del cambio ajeno
          setAviso("Otra persona cambió los turnos mientras los editabas. Se cargó lo que guardó: revisa y repite tu último cambio.");
        },
        alFallar: () => setError("No se pudo guardar. Tu cambio sigue en pantalla y se reintenta solo."),
      }),
    [campoId],
  );
  useReintentos(cola);
  useEffect(() => {
    if (qd.data && cola.cargada("turnos", qd.data.version)) setDatos(qd.data.personas ? qd.data : turnosIniciales());
  }, [qd.data, cola]);
  const rango = rangoCalculo(mes);
  const qr = useAsync(() => api.riegoTurnos(campoId, rango.desde, rango.hasta), [campoId, rango.desde, rango.hasta]);

  const res = useMemo<ResultadoTurnos | null>(() => (datos && qr.data ? calcularTurnos(mes, datos, qr.data) : null), [mes, datos, qr.data]);

  /** Toda edición pasa por acá: se guarda completa, en orden y con versión, y queda en el historial. */
  const guardar = (cambiar: (d: TurnosDatos) => void, que: string) => {
    if (!datos || soloLectura) return;
    const nuevo = structuredClone(datos);
    cambiar(nuevo);
    nuevo.cambios = [{ en: new Date().toISOString(), por: usuario?.nombre ?? "—", que }, ...nuevo.cambios].slice(0, 300);
    setDatos(nuevo);
    setAviso(null);
    void cola.guardar("turnos", nuevo);
  };

  /** Quién hace cada turno (undefined = automático, [] = nadie); varios cambios, un solo guardado. */
  const asignar = (cambios: CambioTurno[], que: string) => {
    if (res && datos && !soloLectura)
      setUltimo({
        antes: res,
        turnosAntes: structuredClone(datos.turnos),
        propuestaAntes: structuredClone(datos.propuesta),
        que,
        tocados: new Set(cambios.map((c) => `${c.fecha}|${c.t}`)),
      });
    guardar((d) => {
      // Se guarda la propuesta automática de ahora: el cálculo la respeta y el cambio no reordena el resto.
      if (res) {
        d.propuesta ??= {};
        for (const [f, dia] of Object.entries(res.diaDe)) {
          const auto: Partial<Record<TipoTurno, string[]>> = {};
          for (const t of ["noche", "dia", "tarde"] as TipoTurno[]) if (!dia.manual[t] && dia.asignado[t].length) auto[t] = dia.asignado[t];
          if (Object.keys(auto).length) d.propuesta[f] = auto;
          else delete d.propuesta[f];
        }
      }
      for (const { fecha: f, t, ids } of cambios) {
        if (ids === undefined) {
          delete d.turnos[f]?.[t];
          if (d.turnos[f] && !Object.keys(d.turnos[f]).length) delete d.turnos[f];
        } else (d.turnos[f] ??= {})[t] = ids;
      }
    }, que);
  };

  const deshacer = () => {
    if (!ultimo) return;
    const { turnosAntes, propuestaAntes, que } = ultimo;
    guardar((d) => {
      d.turnos = structuredClone(turnosAntes);
      d.propuesta = structuredClone(propuestaAntes);
    }, `deshecho: ${que}`);
    setUltimo(null);
  };

  const nombre = (id: string) => datos?.personas.find((p) => p.id === id)?.nombre ?? "?";
  const corto = (id: string) => nombre(id).split(" ")[0];

  const avisos = res ? res.dias.flatMap((d) => d.avisos.map((a) => ({ fecha: d.fecha, a }))) : [];

  /** Lo que el último cambio movió además de lo que se tocó a mano. */
  const movidos = useMemo(() => {
    if (!ultimo || !res) return [];
    const nom = (ids: string[]) => ids.map((id) => datos?.personas.find((p) => p.id === id)?.nombre.split(" ")[0] ?? "?").join(" y ") || "nadie";
    const out: string[] = [];
    for (const [f, d] of Object.entries(res.diaDe)) {
      const a = ultimo.antes.diaDe[f];
      if (!a) continue;
      for (const t of ["noche", "dia", "tarde"] as TipoTurno[]) {
        if (ultimo.tocados.has(`${f}|${t}`) || a.asignado[t].join() === d.asignado[t].join()) continue;
        out.push(`${Number(f.slice(8))} ${LETRA_DIA[diaSemana(f)]} ${t === "dia" ? "turno día" : NOMBRE_TURNO[t]}: ${nom(a.asignado[t])} → ${nom(d.asignado[t])}`);
      }
    }
    return out;
  }, [ultimo, res, datos]);
  const conteo = res
    ? {
        noche: res.dias.filter((d) => d.asignado.noche.length).length,
        dia: res.dias.filter((d) => d.asignado.dia.length).length,
        tarde: res.dias.filter((d) => d.asignado.tarde.length).length,
        he: res.pago.reduce((s, p) => s + p.v.CT, 0),
        sugeridas: res.filas.reduce((s, fl) => s + heSugeridasMes(fl, mes).total, 0),
        bonos: res.pago.reduce((s, p) => s + p.v.CX, 0),
        pagar: res.pago.reduce((s, p) => s + p.v.DA + p.v.DC + p.v.DE + p.v.DG + p.v.DI + p.v.DM, 0),
      }
    : null;
  const hayManual =
    !!datos &&
    !!res &&
    (res.fechas.some((f) => f in datos.riego || f in datos.turnos) ||
      Object.keys(datos.celdas).some((k) => k.slice(-10, -3) === mes) ||
      Object.keys(datos.pago[mes] ?? {}).length > 0);

  const [anio, nMes] = mes.split("-").map(Number);

  return (
    <Shell
      titulo="Turnos"
      ancho="completo"
      entrada={false}
      right={
        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          <div data-ayuda="turnos-vista" role="group" aria-label="Vista" style={{ display: "flex", border: `1px solid ${T.line}`, borderRadius: 3, overflow: "hidden" }}>
            {(["sencilla", "planilla"] as Vista[]).map((v) => (
              <button
                key={v}
                onClick={() => elegirVista(v)}
                aria-pressed={vista === v}
                style={{
                  fontFamily: FONT_MONO,
                  fontSize: 11,
                  padding: "5px 11px",
                  border: "none",
                  background: vista === v ? T.navy : T.surface,
                  color: vista === v ? "#fff" : T.inkSoft,
                  cursor: "pointer",
                }}
              >
                {v}
              </button>
            ))}
          </div>
          <div data-ayuda="turnos-mes" style={{ display: "flex", alignItems: "center", border: `1px solid ${T.line}`, borderRadius: 3, background: T.surface }}>
            <button aria-label="Mes anterior" onClick={() => irAMes(mesAnterior(mes))} style={flecha}>
              <ChevronLeft size={15} />
            </button>
            <span style={{ fontFamily: FONT_MONO, fontSize: 12, color: T.ink, minWidth: 118, textAlign: "center" }}>
              {MESES[nMes - 1]} {anio}
            </span>
            <button aria-label="Mes siguiente" onClick={() => irAMes(mesSiguiente(mes))} style={flecha}>
              <ChevronRight size={15} />
            </button>
          </div>
          <Boton
            ayuda="turnos-excel"
            disabled={!res || !datos}
            onClick={() =>
              res &&
              datos &&
              void import("@/lib/exportarTurnos").then((m) => m.exportarTurnos(res, reglasEn(datos.reglas, `${mes}-01`))).catch(avisarFalloDescarga)
            }
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
              <Download size={12} /> Excel
            </span>
          </Boton>
          <Boton ayuda="turnos-personas" onClick={() => setPanel("personas")}>
            personas
          </Boton>
          <Boton ayuda="turnos-reglas" onClick={() => setPanel("reglas")}>
            reglas
          </Boton>
          {!soloLectura && hayManual && (
            <Boton
              onClick={() => {
                if (!window.confirm(`¿Volver a la propuesta automática en ${MESES[nMes - 1]}? Se borra todo lo puesto a mano en el mes (riego, turnos, horas extra y pago). Las semanas ya entregadas no cambian; el resto se vuelve a repartir parejo.`)) return;
                guardar((d) => {
                  for (const f of res!.fechas) {
                    delete d.riego[f];
                    delete d.turnos[f];
                  }
                  for (const f of Object.keys(res!.diaDe)) delete d.propuesta?.[f];
                  for (const k of Object.keys(d.celdas)) if (k.slice(-10, -3) === mes) delete d.celdas[k];
                  delete d.pago[mes];
                }, `${MESES[nMes - 1]} ${anio}: vuelta a la propuesta automática`);
              }}
            >
              volver a lo automático
            </Boton>
          )}
        </div>
      }
    >
      {error && (
        <div role="alert" style={{ marginBottom: 10, fontFamily: FONT_SANS, fontSize: 12, color: T.alert }}>
          {error}
        </div>
      )}
      {aviso && (
        <div role="alert" style={{ marginBottom: 10, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, background: T.soilSoft, color: T.soil, borderRadius: 4, padding: "8px 12px", fontFamily: FONT_SANS, fontSize: 12.5 }}>
          <span>{aviso}</span>
          <button onClick={() => setAviso(null)} aria-label="Cerrar aviso" style={{ border: "none", background: "none", cursor: "pointer", color: T.soil, padding: 4, display: "grid" }}>
            <X size={15} />
          </button>
        </div>
      )}
      {(qd.error || qr.error) && (
        <div role="alert" style={{ fontFamily: FONT_SANS, fontSize: 12, color: T.alert }}>
          No se pudieron cargar los turnos.
        </div>
      )}
      {!res || !datos || !conteo ? (
        !(qd.error || qr.error) && <div style={{ fontFamily: FONT_SANS, color: T.muted, padding: 20 }}>Cargando…</div>
      ) : (
        <Stack gap={14}>
          {/* Barra del mes */}
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "stretch",
              background: T.surface,
              border: `1px solid ${T.line}`,
              borderRadius: 6,
              overflow: "hidden",
            }}
          >
            {[
              ["mes", `${MESES[nMes - 1]}`],
              ["noches", String(conteo.noche)],
              ["turnos día", String(conteo.dia)],
              ["tardes", String(conteo.tarde)],
              ["horas extra", fmtNum(conteo.he)],
              ["HE sugeridas", fmtNum(conteo.sugeridas)],
              ["bonos de turno", `$ ${pesos(conteo.bonos)}`],
              ["total con colación y mov.", `$ ${pesos(conteo.pagar)}`],
            ].map(([k, v]) => (
              <div key={k} style={{ padding: "8px 14px", borderRight: `1px solid ${T.lineSoft}`, flex: "1 1 96px", minWidth: 0 }}>
                <div style={{ fontFamily: FONT_MONO, fontSize: 9.5, letterSpacing: 0.4, color: T.muted, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{k}</div>
                <div style={{ fontFamily: FONT_MONO, fontSize: 15, fontWeight: 600, color: T.ink, fontVariantNumeric: "tabular-nums", marginTop: 1, whiteSpace: "nowrap" }}>{v}</div>
              </div>
            ))}
            {avisos.length > 0 && (
              <button
                onClick={() => setVerAvisos((v) => !v)}
                style={{ padding: "8px 16px", border: "none", background: T.alertSoft, cursor: "pointer", textAlign: "left", flex: "0 0 auto" }}
              >
                <div style={{ fontFamily: FONT_MONO, fontSize: 9.5, letterSpacing: 0.4, color: T.alert }}>avisos</div>
                <div style={{ fontFamily: FONT_MONO, fontSize: 15, fontWeight: 600, color: T.alert, marginTop: 1 }}>{avisos.length}</div>
              </button>
            )}
          </div>
          {verAvisos && avisos.length > 0 && (
            <ul style={{ margin: 0, padding: "8px 14px 8px 30px", background: T.surface, border: `1px solid ${T.alertSoft}`, borderRadius: 6 }}>
              {avisos.map(({ fecha, a }, i) => (
                <li key={i} style={{ fontFamily: FONT_SANS, fontSize: 12, color: T.inkSoft, padding: "2px 0" }}>
                  <button
                    onClick={() => {
                      elegirVista("sencilla");
                      setLunesVista(lunesDe(fecha));
                    }}
                    title="ver esa semana"
                    style={{ border: "none", background: "none", padding: 0, cursor: "pointer", font: "inherit", color: "inherit", textAlign: "left" }}
                  >
                    <span style={{ fontFamily: FONT_MONO, color: T.alert }}>{Number(fecha.slice(8))} {LETRA_DIA[diaSemana(fecha)]}</span> · {a}
                  </button>
                </li>
              ))}
            </ul>
          )}

          {ultimo && movidos.length > 0 && (
            <div role="status" style={{ display: "flex", gap: 12, alignItems: "flex-start", padding: "8px 12px", background: T.surface, border: `1px solid ${T.soil}`, borderRadius: 6 }}>
              <div style={{ flex: 1, minWidth: 0, fontFamily: FONT_SANS, fontSize: 12, color: T.inkSoft }}>
                <div style={{ color: T.ink, fontWeight: 600, marginBottom: 2 }}>
                  Para cumplir las reglas, este cambio también movió {movidos.length === 1 ? "otro turno" : `${movidos.length} turnos`}:
                </div>
                {movidos.slice(0, 12).map((m) => (
                  <div key={m} style={{ fontFamily: FONT_MONO, fontSize: 11 }}>
                    {m}
                  </div>
                ))}
                {movidos.length > 12 && <div style={{ fontFamily: FONT_MONO, fontSize: 11, color: T.muted }}>y {movidos.length - 12} más</div>}
              </div>
              <Boton onClick={deshacer}>
                <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                  <Undo2 size={12} /> deshacer
                </span>
              </Boton>
              <button aria-label="Cerrar" onClick={() => setUltimo(null)} style={{ border: "none", background: "none", cursor: "pointer", color: T.faint, padding: 2 }}>
                <X size={14} />
              </button>
            </div>
          )}

          {vista === "sencilla" ? (
            <VistaSemana
              key={mes}
              res={res}
              datos={datos}
              soloLectura={soloLectura}
              alAsignar={asignar}
              lunes={lunesVista}
              alLunes={setLunesVista}
              alEntregar={(lunes) => {
                const dias = Array.from({ length: 7 }, (_, k) => res.diaDe[sumar(lunes, k)]).filter(Boolean);
                void import("@/lib/exportarSemanaPdf")
                  .then((m) => m.exportarSemanaPdf({ lunes, diaDe: res.diaDe, filas: res.filas, reglas: datos.reglas, campo: campo?.nombre ?? "" }))
                  .then(() =>
                    guardar((d) => {
                      d.publicado ??= {};
                      for (const dia of dias) d.publicado[dia.fecha] = structuredClone(dia.asignado);
                    }, `semana ${semanaIso(lunes)} entregada (PDF)`),
                  )
                  .catch(avisarFalloDescarga);
              }}
              alReabrir={(lunes) => {
                if (!window.confirm(`¿Reabrir la semana ${semanaIso(lunes)}? Ya se entregó: al reabrirla, la app puede cambiar quién hace cada turno.`)) return;
                guardar((d) => {
                  for (let k = 0; k < 7; k++) delete d.publicado?.[sumar(lunes, k)];
                }, `semana ${semanaIso(lunes)} reabierta`);
              }}
            />
          ) : (
          <>
          <div data-ayuda="turnos-grilla">
            <Section flush>
              <Grilla
                res={res}
                datos={datos}
                soloLectura={soloLectura}
                corto={corto}
                alEditarRiego={setRiegoEnEdicion}
                alAsignar={(f, t, ids) =>
                  asignar([{ fecha: f, t, ids }], `${f}: ${NOMBRE_TURNO[t]} → ${ids === undefined ? "automático" : ids.length ? ids.map(nombre).join(", ") : "nadie"}`)
                }
                alHe={(pid, f, v) =>
                  guardar(
                    (d) => {
                      const k = `${pid}|${f}`;
                      if (v == null) {
                        delete d.celdas[k]?.he;
                        if (d.celdas[k] && !Object.keys(d.celdas[k]).length) delete d.celdas[k];
                      } else (d.celdas[k] ??= {}).he = v;
                    },
                    `${f} ${nombre(pid)}: horas extra → ${v == null ? "ninguna" : fmtNum(v)}`,
                  )
                }
              />
            </Section>
          </div>

          <div data-ayuda="turnos-pago">
            <Section title={`Pago de ${MESES[nMes - 1]}`} flush>
              <PagoTurnos
                filas={res.pago.filter((p) => p.persona.rotacion || p.v.CO + p.v.CP > 0)}
                soloLectura={soloLectura}
                alCambiar={(pid, campo, valor, nom) =>
                  guardar(
                    (d) => {
                      const m = (d.pago[mes] ??= {});
                      const p = (m[pid] ??= {});
                      if (valor == null) delete p[campo];
                      else p[campo] = valor;
                      if (!Object.keys(p).length) delete m[pid];
                      if (!Object.keys(m).length) delete d.pago[mes];
                    },
                    `${MESES[nMes - 1]} ${anio} · ${nom} · ${campo} → ${valor == null ? "automático" : typeof valor === "number" ? fmtNum(valor) : valor}`,
                  )
                }
              />
            </Section>
          </div>
          </>
          )}
        </Stack>
      )}

      {panel === "personas" && datos && (
        <PanelPersonas
          personas={datos.personas}
          soloLectura={soloLectura}
          alCerrar={() => setPanel(null)}
          alGuardar={(personas) => guardar((d) => void (d.personas = personas), "personas cambiadas")}
        />
      )}
      {panel === "reglas" && datos && (
        <PanelReglas
          reglas={datos.reglas}
          festivos={datos.festivos}
          cambios={datos.cambios}
          mes={mes}
          soloLectura={soloLectura}
          alCerrar={() => setPanel(null)}
          alGuardar={(reglas, festivos, que) =>
            guardar((d) => {
              d.reglas = reglas;
              d.festivos = festivos;
            }, que)
          }
        />
      )}
      {riegoEnEdicion && datos && (
        <EditorRiego
          dia={riegoEnEdicion}
          manual={riegoEnEdicion.fecha in datos.riego}
          alCerrar={() => setRiegoEnEdicion(null)}
          alGuardar={(v) => {
            const f = riegoEnEdicion.fecha;
            guardar(
              (d) => {
                if (v === undefined) delete d.riego[f];
                else d.riego[f] = v;
              },
              `${f}: riego → ${v === undefined ? "el de la programación" : v ? `${aHora(v.inicio)}–${aHora(v.fin)}` : "sin riego"}`,
            );
            setRiegoEnEdicion(null);
          }}
        />
      )}
    </Shell>
  );
}

const flecha: React.CSSProperties = { border: "none", background: "none", cursor: "pointer", color: T.inkSoft, padding: "5px 6px", display: "grid", placeItems: "center" };

// ─────────────────────────────────────────────────────────────────── grilla

function Grilla({
  res,
  datos,
  soloLectura,
  corto,
  alEditarRiego,
  alAsignar,
  alHe,
}: {
  res: ResultadoTurnos;
  datos: TurnosDatos;
  soloLectura: boolean;
  corto: (id: string) => string;
  alEditarRiego: (d: DiaTurnos) => void;
  alAsignar: (fecha: string, t: TipoTurno, ids: string[] | undefined) => void;
  alHe: (pid: string, fecha: string, v: number | null) => void;
}) {
  const filas = res.filas.filter((fl) => seMuestra(fl, res.fechas)).sort((a, b) => Number(b.persona.rotacion) - Number(a.persona.rotacion));
  const caseteros = datos.personas.filter((p) => p.rotacion);
  const otros = datos.personas.filter((p) => !p.rotacion);
  const fondoDia = (d: DiaTurnos) => (d.tipo === "festivo" ? T.soilSoft : d.tipo === "habil" ? undefined : "#F4F6FA");
  const bordeDia = { borderLeft: `1px solid ${T.line}` };

  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ borderCollapse: "separate", borderSpacing: 0, tableLayout: "fixed" }}>
        <colgroup>
          <col style={{ width: ANCHO_NOMBRE }} />
          {res.fechas.flatMap((f) => [0, 1, 2].map((i) => <col key={`${f}${i}`} style={{ width: SUB }} />))}
          <col style={{ width: 40 }} />
          <col style={{ width: 40 }} />
          <col style={{ width: 44 }} />
        </colgroup>
        <thead>
          <tr>
            <th style={{ ...th, ...pegado, textAlign: "left" }} />
            {res.dias.map((d) => (
              <th
                key={d.fecha}
                colSpan={3}
                title={d.festivo ?? undefined}
                style={{ ...th, ...bordeDia, background: fondoDia(d) ?? T.surface, color: d.tipo === "festivo" ? T.soil : d.tipo === "habil" ? T.inkSoft : T.ink, padding: "4px 0", lineHeight: 1.15 }}
              >
                <div style={{ fontSize: 12, fontWeight: 600 }}>{Number(d.fecha.slice(8))}</div>
                <div style={{ fontSize: 9 }}>{d.tipo === "festivo" ? "fest." : LETRA_DIA[diaSemana(d.fecha)]}</div>
              </th>
            ))}
            <th colSpan={3} style={{ ...th, ...bordeDia }}>
              mes
            </th>
          </tr>
        </thead>
        <tbody>
          {/* Riego del día */}
          <tr>
            <td style={{ ...td, ...pegado, ...etiqueta }}>riego</td>
            {res.dias.map((d) => {
              const r = d.riego;
              return (
                <td key={d.fecha} colSpan={3} style={{ ...td, ...bordeDia, background: fondoDia(d), padding: 0, height: 34 }}>
                  <button
                    disabled={soloLectura}
                    onClick={() => alEditarRiego(d)}
                    title={[
                      r.inicio == null ? "sin riego" : `${aHora(r.inicio)}–${aHora(r.fin!)} · ${fmtNum(r.horas)} h`,
                      r.origen === "estimado" ? "riego estimado (el día no tiene programación guardada)" : r.origen === "manual" ? "puesto a mano" : r.origen === "programa" ? "de la programación diaria" : r.origen === "planificacion" ? "según la planificación" : "",
                      ...d.avisos,
                    ]
                      .filter(Boolean)
                      .join("\n")}
                    style={{
                      width: "100%",
                      height: 34,
                      border: "none",
                      background: "none",
                      cursor: soloLectura ? "default" : "pointer",
                      fontFamily: FONT_MONO,
                      fontSize: 9.5,
                      lineHeight: 1.2,
                      color: r.origen === "manual" ? T.soil : r.origen === "estimado" ? T.muted : T.water,
                      position: "relative",
                      padding: 0,
                    }}
                  >
                    {r.inicio == null ? (
                      <span style={{ color: T.faint }}>—</span>
                    ) : (
                      <>
                        <div>{aHora(r.inicio)}</div>
                        <div>{aHora(r.fin!)}</div>
                      </>
                    )}
                    {d.avisos.length > 0 && <span style={{ position: "absolute", top: 3, right: 3, width: 5, height: 5, borderRadius: 3, background: T.alert }} />}
                  </button>
                </td>
              );
            })}
            <td colSpan={3} style={{ ...td, ...bordeDia }} />
          </tr>
          {(["noche", "dia", "tarde"] as TipoTurno[]).map((t) => (
            <tr key={t}>
              <td style={{ ...td, ...pegado, ...etiqueta }}>{t === "dia" ? "turno día" : NOMBRE_TURNO[t]}</td>
              {res.dias.map((d) => (
                <td key={d.fecha} colSpan={3} style={{ ...td, ...bordeDia, background: fondoDia(d), padding: 0 }}>
                  {t === "dia" && d.tipo === "habil" ? (
                    <span style={{ color: T.faint, fontSize: 9.5 }}>jornada</span>
                  ) : (
                    <SelectorTurno
                      dia={d}
                      t={t}
                      caseteros={caseteros}
                      otros={otros}
                      corto={corto}
                      soloLectura={soloLectura}
                      alElegir={(ids) => alAsignar(d.fecha, t, ids)}
                    />
                  )}
                </td>
              ))}
              <td colSpan={3} style={{ ...td, ...bordeDia, color: T.muted }}>
                {res.dias.filter((d) => d.asignado[t].length).length}
              </td>
            </tr>
          ))}

          {/* Encabezado de la planilla por persona */}
          <tr>
            <td style={{ ...td, ...pegado, ...etiqueta, borderTop: `1px solid ${T.line}`, background: T.bg }}>persona</td>
            {res.dias.map((d) =>
              ["12.000", "5.500", "HE"].map((s, i) => (
                <td
                  key={`${d.fecha}${i}`}
                  style={{ ...td, borderTop: `1px solid ${T.line}`, background: T.bg, fontSize: 8, color: T.muted, height: 18, ...(i === 0 ? bordeDia : {}) }}
                >
                  {s === "12.000" ? "12" : s === "5.500" ? "5,5" : "HE"}
                </td>
              )),
            )}
            {["N° 12", "N° 5,5", "HE"].map((s, i) => (
              <td key={s} style={{ ...td, borderTop: `1px solid ${T.line}`, background: T.bg, fontSize: 8.5, color: T.muted, height: 18, ...(i === 0 ? bordeDia : {}) }}>
                {s}
              </td>
            ))}
          </tr>
          {filas.map((fl, idx) => {
            const p = fl.persona;
            const primeraDeOtros = !p.rotacion && (idx === 0 || filas[idx - 1].persona.rotacion);
            let n12 = 0;
            let n55 = 0;
            let he = 0;
            for (const f of res.fechas) {
              const c = fl.celdas[f];
              if (c.c12 != null) n12++;
              if (c.c55 != null) n55++;
              he += c.he ?? 0;
            }
            const sugeridas = heSugeridasMes(fl, res.mes).total;
            return (
              <tr key={p.id}>
                <td
                  style={{
                    ...td,
                    ...pegado,
                    textAlign: "left",
                    padding: "0 10px",
                    fontFamily: FONT_SANS,
                    fontSize: 12,
                    color: p.rotacion ? T.ink : T.inkSoft,
                    fontWeight: p.rotacion ? 500 : 400,
                    borderTop: primeraDeOtros ? `1px solid ${T.line}` : undefined,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                  }}
                  title={fl.semanas.length ? fl.semanas.map((s) => `semana del ${Number(s.lunes.slice(8))}: ${fmtNum(s.horas)} h de ${fmtNum(s.base)} h`).join("\n") : undefined}
                >
                  {p.nombre}
                </td>
                {res.fechas.map((f) => {
                  const c = fl.celdas[f];
                  const fondo = c.actividad && c.actividad !== "jornada" ? TINTE[c.actividad] : undefined;
                  const borde = { borderTop: primeraDeOtros ? `1px solid ${T.line}` : undefined, background: fondo };
                  /** 12.000 y 5.500 salen de quién hace cada turno: se cambian arriba, no acá. */
                  const fija = (campo: "c12" | "c55", primera: boolean) => (
                    <td
                      key={campo}
                      title={c.actividad === "descanso" ? "descanso" : undefined}
                      style={{ ...td, ...(primera ? bordeDia : {}), ...borde, fontFamily: FONT_MONO, fontSize: 11, color: T.ink, height: 24 }}
                    >
                      {num(c[campo])}
                    </td>
                  );
                  return [
                    fija("c12", true),
                    fija("c55", false),
                    <td key="he" style={{ ...td, ...borde }}>
                      <CeldaEditable
                        ancho={SUB}
                        texto={num(c.he)}
                        crudo={num(c.he)}
                        manual={c.manual.he}
                        sugerido={c.he == null && c.heSugerida > 0 ? fmtNum(c.heSugerida) : undefined}
                        soloLectura={soloLectura}
                        titulo={c.heSugerida > 0 ? `sugeridas: ${fmtNum(c.heSugerida)} h (no se suman)\n${c.detalleHe}` : undefined}
                        alConfirmar={(s) => alHe(p.id, f, leerDecimal(s))}
                        alRevertir={() => alHe(p.id, f, null)}
                      />
                    </td>,
                  ];
                })}
                <td style={{ ...td, ...bordeDia, borderTop: primeraDeOtros ? `1px solid ${T.line}` : undefined, fontWeight: 600, color: T.ink }}>{n12 || ""}</td>
                <td style={{ ...td, borderTop: primeraDeOtros ? `1px solid ${T.line}` : undefined, fontWeight: 600, color: T.ink }}>{n55 || ""}</td>
                <td style={{ ...td, borderTop: primeraDeOtros ? `1px solid ${T.line}` : undefined, fontWeight: 600, color: he ? T.ink : T.faint }} title={sugeridas ? `sugeridas en el mes (no se suman): ${fmtNum(sugeridas)} h\n${fl.semanas.filter((s) => s.extra > 0 && sumar(s.lunes, 3).startsWith(res.mes)).map((s) => `semana del ${Number(s.lunes.slice(8))}: ${fmtNum(s.horas)} h − ${fmtNum(s.base)} h = ${fmtNum(s.extra)} h`).join("\n")}` : undefined}>
                  {he ? fmtNum(he) : sugeridas ? fmtNum(sugeridas) : ""}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

const pegado: React.CSSProperties = {
  position: "sticky",
  left: 0,
  zIndex: 2,
  background: T.surface,
  borderRight: `1px solid ${T.line}`,
  width: ANCHO_NOMBRE,
  maxWidth: ANCHO_NOMBRE,
};
const etiqueta: React.CSSProperties = { textAlign: "left", padding: "0 10px", fontFamily: FONT_MONO, fontSize: 10.5, color: T.muted };

/** Quién hace el turno: muestra el nombre corto; un select invisible encima permite cambiarlo. */
function SelectorTurno({
  dia,
  t,
  caseteros,
  otros,
  corto,
  soloLectura,
  alElegir,
}: {
  dia: DiaTurnos;
  t: TipoTurno;
  caseteros: TurnosDatos["personas"];
  otros: TurnosDatos["personas"];
  corto: (id: string) => string;
  soloLectura: boolean;
  alElegir: (ids: string[] | undefined) => void;
}) {
  const ids = dia.asignado[t];
  const manual = dia.manual[t];
  const falta = dia.requerido[t] && ids.length === 0;
  const he = t === "tarde" && ids.length ? dia.heTarde : 0;
  const valor = manual ? (ids[0] ?? "__nadie") : "";
  const texto = ids.length ? ids.map(corto).join("+") : falta ? "falta" : "";
  return (
    <div
      style={{
        position: "relative",
        height: 24,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        gap: 2,
        background: falta ? T.alertSoft : ids.length ? TINTE[t] : undefined,
        color: falta ? T.alert : manual ? T.soil : T.ink,
        fontFamily: FONT_SANS,
        fontSize: 10.5,
        fontWeight: ids.length ? 500 : 400,
        overflow: "hidden",
        whiteSpace: "nowrap",
        textDecoration: manual ? "underline dotted" : "none",
        textUnderlineOffset: 3,
      }}
    >
      <span style={{ overflow: "hidden", textOverflow: "ellipsis", maxWidth: he ? 52 : 72 }}>{texto}</span>
      {he > 0 && <span style={{ fontFamily: FONT_MONO, fontSize: 9, color: T.muted }}>+{fmtNum(he)}?</span>}
      {!soloLectura && (
        <select
          aria-label={`${NOMBRE_TURNO[t]} del ${dia.fecha}`}
          value={valor}
          title={[
            ids.length ? ids.map(corto).join(", ") : "",
            he ? `${fmtNum(he)} h extra sugeridas después de las 22:00 (no se suman)` : "",
            dia.entregado ? "semana entregada" : "",
            manual ? "puesto a mano" : dia.requerido[t] ? "propuesta automática" : "",
          ]
            .filter(Boolean)
            .join(" · ") || undefined}
          onChange={(e) => {
            const v = e.target.value;
            alElegir(v === "" ? undefined : v === "__nadie" ? [] : [v]);
          }}
          style={{ position: "absolute", inset: 0, opacity: 0, cursor: "pointer", width: "100%" }}
        >
          <option value="">automático</option>
          <optgroup label="caseteros">
            {caseteros.map((p) => (
              <option key={p.id} value={p.id}>
                {p.nombre}
              </option>
            ))}
          </optgroup>
          {otros.length > 0 && (
            <optgroup label="otros">
              {otros.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nombre}
                </option>
              ))}
            </optgroup>
          )}
          <option value="__nadie">nadie</option>
        </select>
      )}
    </div>
  );
}

/** Riego de un día puesto a mano: de qué hora a qué hora de ese día (00:00 a 24:00). */
function EditorRiego({
  dia,
  manual,
  alCerrar,
  alGuardar,
}: {
  dia: DiaTurnos;
  manual: boolean;
  alCerrar: () => void;
  alGuardar: (v: { inicio: number; fin: number } | null | undefined) => void;
}) {
  const ini0 = dia.riego.inicio != null ? aHora(dia.riego.inicio) : "08:00";
  const fin0 = dia.riego.fin != null ? aHora(dia.riego.fin) : "17:00";
  const [ini, setIni] = useState(ini0);
  const [fin, setFin] = useState(fin0);
  const v = riegoDesdeHoras(ini, fin);
  const n = Number(dia.fecha.slice(8));
  return (
    <Panel
      titulo={`Riego del ${n} ${LETRA_DIA[diaSemana(dia.fecha)]}`}
      ancho={420}
      sucio={ini !== ini0 || fin !== fin0}
      alCerrar={alCerrar}
      pie={
        <>
          {manual && <Boton onClick={() => alGuardar(undefined)}>el de la programación</Boton>}
          <Boton tono="peligro" onClick={() => alGuardar(null)}>
            sin riego
          </Boton>
          <Boton tono="principal" disabled={!v} onClick={() => alGuardar(v)}>
            guardar
          </Boton>
        </>
      }
    >
      <div style={{ display: "flex", gap: 14, alignItems: "flex-end", fontFamily: FONT_MONO, fontSize: 11, color: T.muted }}>
        <label style={{ display: "grid", gap: 4 }}>
          desde
          <input type="time" value={ini} onChange={(e) => setIni(e.target.value)} style={{ ...campoTexto, fontSize: 13 }} />
        </label>
        <label style={{ display: "grid", gap: 4 }}>
          hasta
          <input type="time" value={fin} onChange={(e) => setFin(e.target.value)} style={{ ...campoTexto, fontSize: 13 }} />
        </label>
        {v && (
          <span style={{ fontFamily: FONT_DISPLAY, fontSize: 15, fontWeight: 700, color: T.ink, paddingBottom: 4 }}>{fmtNum((v.fin - v.inicio) / 60)} h</span>
        )}
      </div>
      {!v && ini && fin && (
        <div style={{ fontFamily: FONT_SANS, fontSize: 12, color: T.alert, marginTop: 10 }}>
          El riego de un día va de 00:00 a 24:00: lo que pasa de medianoche se pone en el día siguiente.
        </div>
      )}
    </Panel>
  );
}
