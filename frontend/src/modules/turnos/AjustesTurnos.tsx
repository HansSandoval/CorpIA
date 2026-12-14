/** Paneles de la hoja Turnos: personas (caseteros y datos de pago) y reglas (con vigencia), festivos e historial. */
import { Fragment, useState, type ReactNode } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { TurnosCambio, TurnosFestivo, TurnosPersona, TurnosReglas } from "@/api";
import { FONT_MONO, FONT_SANS, T } from "@/design/tokens";
import { REGLAS_INICIALES } from "@/lib/turnos";
import { descartarCambios } from "@/lib/descartarCambios";
import { Boton, Panel, campoTexto, leerDecimal, leerNum, num, th } from "./comun";

const tdA: React.CSSProperties = { padding: "4px 5px", borderBottom: `1px solid ${T.lineSoft}`, verticalAlign: "middle" };

function NumCampo({ valor, alCambiar, ancho = 76, pct, pesos: esPesos, deshabilitado }: { valor: number; alCambiar: (n: number) => void; ancho?: number; pct?: boolean; pesos?: boolean; deshabilitado?: boolean }) {
  const [t, setT] = useState<string | null>(null);
  const mostrar = pct ? num(valor * 100) : esPesos ? String(valor) : num(valor);
  return (
    <input
      value={t ?? mostrar}
      disabled={deshabilitado}
      onChange={(e) => setT(e.target.value)}
      onBlur={() => {
        if (t == null) return;
        const n = esPesos ? leerNum(t) : leerDecimal(t);
        if (n != null) alCambiar(pct ? n / 100 : n);
        setT(null);
      }}
      style={{ ...campoTexto, width: ancho, textAlign: "right" }}
    />
  );
}

// ─────────────────────────────────────────────────────────────────── personas

export function PanelPersonas({
  personas,
  soloLectura,
  alGuardar,
  alCerrar,
}: {
  personas: TurnosPersona[];
  soloLectura: boolean;
  alGuardar: (p: TurnosPersona[]) => void;
  alCerrar: () => void;
}) {
  const [lista, setLista] = useState(() => structuredClone(personas));
  const [abierta, setAbierta] = useState<string | null>(null);
  const cambiar = (id: string, c: Partial<TurnosPersona>) => setLista((l) => l.map((p) => (p.id === id ? { ...p, ...c } : p)));
  const sucio = JSON.stringify(lista) !== JSON.stringify(personas);

  return (
    <Panel
      titulo="Personas"
      ancho={1080}
      sucio={sucio}
      alCerrar={alCerrar}
      pie={
        <>
          <Boton onClick={() => descartarCambios(sucio) && alCerrar()}>cerrar</Boton>
          {!soloLectura && (
            <Boton
              tono="principal"
              disabled={!sucio || lista.some((p) => !p.nombre.trim())}
              onClick={() => {
                alGuardar(lista.map((p) => ({ ...p, nombre: p.nombre.trim() })));
                alCerrar();
              }}
            >
              guardar
            </Boton>
          )}
        </>
      }
    >
      <table style={{ borderCollapse: "collapse", width: "100%" }}>
        <thead>
          <tr>
            {["nombre", "turnos", "ingreso", "salida", "% AFP+Fonasa", "mov. por turno", "mov. fijo al mes", "mov. helada", "ausencias", ""].map((h) => (
              <th key={h} style={{ ...th, textAlign: "left" }}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lista.map((p) => (
            <Fragment key={p.id}>
              <tr>
                <td style={tdA}>
                  <input value={p.nombre} disabled={soloLectura} onChange={(e) => cambiar(p.id, { nombre: e.target.value })} style={{ ...campoTexto, width: 170, fontFamily: FONT_SANS }} />
                </td>
                <td style={{ ...tdA, textAlign: "center" }}>
                  <input type="checkbox" checked={p.rotacion} disabled={soloLectura} onChange={(e) => cambiar(p.id, { rotacion: e.target.checked })} aria-label={`${p.nombre} hace turnos`} />
                </td>
                <td style={tdA}>
                  <input type="date" value={p.desde ?? ""} disabled={soloLectura} onChange={(e) => cambiar(p.id, { desde: e.target.value || null })} style={campoTexto} />
                </td>
                <td style={tdA}>
                  <input type="date" value={p.hasta ?? ""} disabled={soloLectura} onChange={(e) => cambiar(p.id, { hasta: e.target.value || null })} style={campoTexto} />
                </td>
                <td style={tdA}>
                  <NumCampo valor={p.afp} pct ancho={64} deshabilitado={soloLectura} alCambiar={(n) => cambiar(p.id, { afp: n })} />
                </td>
                <td style={tdA}>
                  <NumCampo valor={p.movTurno} pesos deshabilitado={soloLectura} alCambiar={(n) => cambiar(p.id, { movTurno: n })} />
                </td>
                <td style={tdA}>
                  <NumCampo valor={p.movTurnoFijo} pesos deshabilitado={soloLectura} alCambiar={(n) => cambiar(p.id, { movTurnoFijo: n })} />
                </td>
                <td style={tdA}>
                  <NumCampo valor={p.movHelada} pesos deshabilitado={soloLectura} alCambiar={(n) => cambiar(p.id, { movHelada: n })} />
                </td>
                <td style={tdA}>
                  <button
                    onClick={() => setAbierta(abierta === p.id ? null : p.id)}
                    style={{ ...campoTexto, cursor: "pointer", color: p.ausencias.length ? T.soil : T.muted }}
                  >
                    {p.ausencias.length ? `${p.ausencias.length} ausencia${p.ausencias.length > 1 ? "s" : ""}` : "ninguna"}
                  </button>
                </td>
                <td style={tdA}>
                  {!soloLectura && (
                    <button
                      aria-label={`Quitar a ${p.nombre}`}
                      onClick={() => window.confirm(`¿Quitar a ${p.nombre || "esta persona"} de la lista?`) && setLista((l) => l.filter((x) => x.id !== p.id))}
                      style={{ border: "none", background: "none", cursor: "pointer", color: T.faint }}
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </td>
              </tr>
              {abierta === p.id && (
                <tr>
                  <td colSpan={10} style={{ ...tdA, background: T.bg, padding: "8px 12px" }}>
                    {p.ausencias.map((a, i) => (
                      <div key={i} style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 6 }}>
                        <input type="date" value={a.desde} disabled={soloLectura} onChange={(e) => cambiar(p.id, { ausencias: p.ausencias.map((x, j) => (j === i ? { ...x, desde: e.target.value } : x)) })} style={campoTexto} />
                        <span style={{ fontFamily: FONT_MONO, fontSize: 11, color: T.muted }}>al</span>
                        <input type="date" value={a.hasta} disabled={soloLectura} onChange={(e) => cambiar(p.id, { ausencias: p.ausencias.map((x, j) => (j === i ? { ...x, hasta: e.target.value } : x)) })} style={campoTexto} />
                        <input value={a.motivo} placeholder="vacaciones, licencia, permiso…" disabled={soloLectura} onChange={(e) => cambiar(p.id, { ausencias: p.ausencias.map((x, j) => (j === i ? { ...x, motivo: e.target.value } : x)) })} style={{ ...campoTexto, width: 240, fontFamily: FONT_SANS }} />
                        {!soloLectura && (
                          <button aria-label="Quitar ausencia" onClick={() => cambiar(p.id, { ausencias: p.ausencias.filter((_, j) => j !== i) })} style={{ border: "none", background: "none", cursor: "pointer", color: T.faint }}>
                            <Trash2 size={13} />
                          </button>
                        )}
                      </div>
                    ))}
                    {!soloLectura && (
                      <Boton onClick={() => cambiar(p.id, { ausencias: [...p.ausencias, { desde: hoyIso(), hasta: hoyIso(), motivo: "" }] })}>
                        <Plus size={11} style={{ verticalAlign: -1 }} /> ausencia
                      </Boton>
                    )}
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
      {!soloLectura && (
        <div style={{ marginTop: 10 }}>
          <Boton
            onClick={() =>
              setLista((l) => [
                ...l,
                { id: `p${Date.now().toString(36)}`, nombre: "", rotacion: true, desde: hoyIso(), hasta: null, afp: 0.1816, movTurno: 0, movTurnoFijo: 0, movHelada: 0, ausencias: [] },
              ])
            }
          >
            <Plus size={11} style={{ verticalAlign: -1 }} /> persona
          </Boton>
        </div>
      )}
    </Panel>
  );
}

const hoyIso = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// ───────────────────────────────────────────────────────────────────── reglas

type CampoRegla = Exclude<keyof TurnosReglas, "desde">;
const GRUPOS_REGLAS: { titulo: string; campos: { k: CampoRegla; etiqueta: string; tipo: "hora" | "h" | "$" | "n" }[] }[] = [
  {
    titulo: "Jornada normal (lunes a viernes, sin bono)",
    campos: [
      { k: "jornadaInicio", etiqueta: "entra", tipo: "hora" },
      { k: "jornadaFin", etiqueta: "sale lunes a jueves", tipo: "hora" },
      { k: "jornadaFinViernes", etiqueta: "sale viernes", tipo: "hora" },
      { k: "horasJornada", etiqueta: "horas lunes a jueves", tipo: "h" },
      { k: "horasJornadaViernes", etiqueta: "horas viernes", tipo: "h" },
      { k: "llegadaMin", etiqueta: "llega antes del riego (min)", tipo: "n" },
    ],
  },
  {
    titulo: "Turnos",
    campos: [
      { k: "diaInicio", etiqueta: "día: entra", tipo: "hora" },
      { k: "diaFin", etiqueta: "día: sale", tipo: "hora" },
      { k: "horasDia", etiqueta: "día: horas", tipo: "h" },
      { k: "tardeInicio", etiqueta: "tarde: entra", tipo: "hora" },
      { k: "tardeFin", etiqueta: "tarde: sale (y parte la noche)", tipo: "hora" },
      { k: "horasTarde", etiqueta: "tarde: horas", tipo: "h" },
      { k: "nocheFin", etiqueta: "noche: sale", tipo: "hora" },
      { k: "horasNoche", etiqueta: "noche: horas", tipo: "h" },
    ],
  },
  {
    titulo: "Bonos y pagos",
    campos: [
      { k: "bonoCompleto", etiqueta: "día y tarde fin de semana / festivo, noche", tipo: "$" },
      { k: "bonoTardeHabil", etiqueta: "tarde día hábil", tipo: "$" },
      { k: "colacion", etiqueta: "colación por turno", tipo: "$" },
      { k: "movDiaNormal", etiqueta: "movilización día normal", tipo: "$" },
    ],
  },
  {
    titulo: "Horas extra y descansos",
    campos: [
      { k: "maxHeDia", etiqueta: "máximo horas extra por día", tipo: "h" },
      { k: "baseSemanal", etiqueta: "jornada semanal (h)", tipo: "h" },
      { k: "descansoMinHoras", etiqueta: "descanso mínimo entre turnos (h)", tipo: "h" },
      { k: "domingosLibres", etiqueta: "domingos libres al mes", tipo: "n" },
      { k: "maxDiasSemana", etiqueta: "días máximos de trabajo por semana", tipo: "n" },
    ],
  },
  {
    titulo: "Noches y holgura",
    campos: [
      { k: "maxNochesSeguidas", etiqueta: "noches seguidas máximo", tipo: "n" },
      { k: "maxSemanasNoche", etiqueta: "semanas seguidas con noche máximo", tipo: "n" },
      { k: "toleranciaMin", etiqueta: "holgura con el riego (min, máx. 20)", tipo: "n" },
    ],
  },
];

function Grupo({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <fieldset style={{ border: `1px solid ${T.lineSoft}`, borderRadius: 4, padding: "8px 12px 10px", margin: 0, minWidth: 0 }}>
      <legend style={{ fontFamily: FONT_SANS, fontSize: 11.5, fontWeight: 600, color: T.ink, padding: "0 4px" }}>{titulo}</legend>
      {children}
    </fieldset>
  );
}

export function PanelReglas({
  reglas,
  festivos,
  cambios,
  mes,
  soloLectura,
  alGuardar,
  alCerrar,
}: {
  reglas: TurnosReglas[];
  festivos: TurnosFestivo[];
  cambios: TurnosCambio[];
  mes: string;
  soloLectura: boolean;
  alGuardar: (r: TurnosReglas[], f: TurnosFestivo[], que: string) => void;
  alCerrar: () => void;
}) {
  const versiones = [...reglas].sort((a, b) => a.desde.localeCompare(b.desde));
  const vigente = versiones.filter((v) => v.desde <= `${mes}-01`).pop() ?? versiones[0];
  const [elegida, setElegida] = useState(vigente.desde);
  const [borrador, setBorrador] = useState<TurnosReglas>(() => ({ ...vigente }));
  const [fest, setFest] = useState(() => [...festivos].sort((a, b) => a.fecha.localeCompare(b.fecha)));
  const [vista, setVista] = useState<"reglas" | "festivos" | "historial">("reglas");

  const original = versiones.find((v) => v.desde === elegida)!;
  const reglasSucias = JSON.stringify(borrador) !== JSON.stringify(original);
  const festSucios = JSON.stringify(fest) !== JSON.stringify([...festivos].sort((a, b) => a.fecha.localeCompare(b.fecha)));

  const guardar = () => {
    let nuevas = versiones;
    const partes: string[] = [];
    if (reglasSucias) {
      const existe = versiones.some((v) => v.desde === borrador.desde);
      nuevas = existe ? versiones.map((v) => (v.desde === borrador.desde ? borrador : v)) : [...versiones, borrador];
      partes.push(existe ? `reglas vigentes desde ${borrador.desde} cambiadas` : `reglas nuevas vigentes desde ${borrador.desde}`);
    }
    if (festSucios) partes.push("festivos cambiados");
    alGuardar(nuevas, fest.filter((f) => f.fecha), partes.join(" · "));
    alCerrar();
  };

  return (
    <Panel
      titulo="Reglas"
      ancho={900}
      sucio={reglasSucias || festSucios}
      alCerrar={alCerrar}
      pie={
        <>
          <Boton onClick={() => descartarCambios(reglasSucias || festSucios) && alCerrar()}>cerrar</Boton>
          {!soloLectura && (
            <Boton tono="principal" disabled={!reglasSucias && !festSucios} onClick={guardar}>
              guardar
            </Boton>
          )}
        </>
      }
    >
      <div style={{ display: "flex", gap: 6, marginBottom: 12 }}>
        {(["reglas", "festivos", "historial"] as const).map((v) => (
          <button
            key={v}
            onClick={() => setVista(v)}
            style={{
              fontFamily: FONT_MONO,
              fontSize: 11,
              padding: "5px 11px",
              borderRadius: 3,
              cursor: "pointer",
              border: `1px solid ${vista === v ? T.navy : T.line}`,
              background: vista === v ? T.navySoft : T.surface,
              color: vista === v ? T.navy : T.inkSoft,
            }}
          >
            {v}
          </button>
        ))}
      </div>

      {vista === "reglas" && (
        <>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 12, fontFamily: FONT_MONO, fontSize: 11, color: T.muted }}>
            versiones:
            {versiones.map((v) => (
              <button
                key={v.desde}
                onClick={() => {
                  if (v.desde === elegida || !descartarCambios(reglasSucias)) return;
                  setElegida(v.desde);
                  setBorrador({ ...v });
                }}
                style={{
                  ...campoTexto,
                  cursor: "pointer",
                  borderColor: v.desde === elegida ? T.navy : T.line,
                  color: v.desde === elegida ? T.navy : T.inkSoft,
                }}
              >
                desde {v.desde}
              </button>
            ))}
            <span style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 6 }}>
              vigente desde
              <input
                type="date"
                value={borrador.desde}
                disabled={soloLectura}
                onChange={(e) => e.target.value && setBorrador((b) => ({ ...b, desde: e.target.value }))}
                style={campoTexto}
              />
            </span>
          </div>
          {borrador.desde !== elegida && !versiones.some((v) => v.desde === borrador.desde) && (
            <div style={{ fontFamily: FONT_SANS, fontSize: 12, color: T.navy, marginBottom: 10 }}>
              Al guardar queda una versión nueva desde el {borrador.desde}; lo anterior a esa fecha sigue con las reglas de antes.
            </div>
          )}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(340px, 100%), 1fr))", gap: 12 }}>
            {GRUPOS_REGLAS.map((g) => (
              <Grupo key={g.titulo} titulo={g.titulo}>
                {g.campos.map((c) => (
                  <label key={c.k} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "3px 0", fontFamily: FONT_SANS, fontSize: 12, color: T.inkSoft }}>
                    {c.etiqueta}
                    {c.tipo === "hora" ? (
                      <input
                        type="time"
                        value={borrador[c.k] as string}
                        disabled={soloLectura}
                        onChange={(e) => e.target.value && setBorrador((b) => ({ ...b, [c.k]: e.target.value }))}
                        style={{ ...campoTexto, width: 96 }}
                      />
                    ) : (
                      <NumCampo
                        key={`${borrador.desde}-${c.k}`}
                        valor={(borrador[c.k] ?? REGLAS_INICIALES[c.k]) as number}
                        pesos={c.tipo === "$"}
                        deshabilitado={soloLectura}
                        alCambiar={(n) => setBorrador((b) => ({ ...b, [c.k]: c.k === "toleranciaMin" ? Math.min(20, Math.max(0, n)) : n }))}
                      />
                    )}
                  </label>
                ))}
              </Grupo>
            ))}
          </div>
        </>
      )}

      {vista === "festivos" && (
        <div>
          {fest.map((f, i) => (
            <div key={i} style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 5 }}>
              <input type="date" value={f.fecha} disabled={soloLectura} onChange={(e) => setFest((l) => l.map((x, j) => (j === i ? { ...x, fecha: e.target.value } : x)))} style={campoTexto} />
              <input value={f.nombre} disabled={soloLectura} onChange={(e) => setFest((l) => l.map((x, j) => (j === i ? { ...x, nombre: e.target.value } : x)))} style={{ ...campoTexto, width: 260, fontFamily: FONT_SANS }} />
              {!soloLectura && (
                <button aria-label="Quitar festivo" onClick={() => setFest((l) => l.filter((_, j) => j !== i))} style={{ border: "none", background: "none", cursor: "pointer", color: T.faint }}>
                  <Trash2 size={13} />
                </button>
              )}
            </div>
          ))}
          {!soloLectura && (
            <Boton onClick={() => setFest((l) => [...l, { fecha: `${mes}-01`, nombre: "" }])}>
              <Plus size={11} style={{ verticalAlign: -1 }} /> festivo
            </Boton>
          )}
        </div>
      )}

      {vista === "historial" && (
        <table style={{ borderCollapse: "collapse", width: "100%" }}>
          <thead>
            <tr>
              {["cuándo", "quién", "qué"].map((h) => (
                <th key={h} style={{ ...th, textAlign: "left" }}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {cambios.length === 0 && (
              <tr>
                <td colSpan={3} style={{ ...tdA, fontFamily: FONT_SANS, fontSize: 12, color: T.muted }}>
                  Sin cambios todavía.
                </td>
              </tr>
            )}
            {cambios.slice(0, 200).map((c, i) => (
              <tr key={i}>
                <td style={{ ...tdA, fontFamily: FONT_MONO, fontSize: 11, color: T.muted, whiteSpace: "nowrap" }}>
                  {new Date(c.en).toLocaleString("es-CL", { dateStyle: "short", timeStyle: "short" })}
                </td>
                <td style={{ ...tdA, fontFamily: FONT_SANS, fontSize: 12, color: T.inkSoft, whiteSpace: "nowrap" }}>{c.por}</td>
                <td style={{ ...tdA, fontFamily: FONT_SANS, fontSize: 12, color: T.ink }}>{c.que}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Panel>
  );
}
