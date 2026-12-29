/**
 * Fertilización (fertirriego). Cinco vistas:
 * - Orden del día: los bloques que riegan ese día y lo que les toca del
 *   programa del mes, ya en sacos / litros. Se agrega a la orden, se marca
 *   aplicado y se descarga en el formato DOSIS que usa la caseta.
 * - Mes: aplicado vs. programado por bloque y producto.
 * - Programa: dosis por hectárea de la asesoría (editable) y el pedido del mes.
 * - Ajustes: productos, aplicadores (personas externas) y cuentas contables.
 * - No calza: lo que se contradice entre el libro, la app y el riego.
 *
 * Solo se fertiliza en un riego: la orden propone únicamente para bloques con
 * riego planificado ese día. Cálculos en `@/lib/fertilizacion`.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Download, Minus, Plus, Trash2, Upload, X } from "lucide-react";
import { FONT_DISPLAY, FONT_MONO, FONT_SANS, T } from "@/design/tokens";
import { CodigoBloque, GhostButton, Section, Stack } from "@/design/primitives";
import { Shell } from "@/layout/Shell";
import { useCampo } from "@/context/CampoProvider";
import { useAuth } from "@/context/AuthProvider";
import { api } from "@/api";
import type { Bloque, FertAplicacionInput, FertAplicador, FertProducto, FertSector, Fertilizacion as Fert, ResultadoImportacionFert } from "@/api";
import { useAsync } from "@/lib/useAsync";
import { useEsMovil } from "@/lib/usePantalla";
import { avisarFalloDescarga } from "@/lib/falloDescarga";
import { fechaCompleta, isoHoy, lunesDe, sumarDias } from "@/lib/semana";
import {
  avance,
  contarRiegosRestantes,
  mezclaProhibida,
  moverDosis,
  noCalza,
  nombreMes,
  ordenDelDia,
  sectorFert,
  textoTerreno,
  totalMes,
  type FilaOrden,
} from "@/lib/fertilizacion";

type Pestana = "orden" | "mes" | "programa" | "ajustes" | "nocalza";

const th: React.CSSProperties = {
  fontFamily: FONT_MONO,
  fontSize: 10,
  fontWeight: 500,
  color: T.muted,
  textAlign: "left",
  padding: "7px 8px",
  borderBottom: `1px solid ${T.line}`,
  whiteSpace: "nowrap",
  background: T.surface,
};
const td: React.CSSProperties = {
  fontFamily: FONT_MONO,
  fontSize: 11.5,
  color: T.inkSoft,
  padding: "6px 8px",
  borderBottom: `1px solid ${T.lineSoft}`,
  fontVariantNumeric: "tabular-nums",
  whiteSpace: "nowrap",
  verticalAlign: "middle",
};
const der: React.CSSProperties = { textAlign: "right" };
const r1 = (n: number) => String(Math.round(n * 10) / 10).replace(".", ",");
const r0 = (n: number) => Math.round(n).toLocaleString("es-CL");

export function Fertilizacion() {
  const { campoId, bloques, soloLectura } = useCampo();
  const [pestana, setPestana] = useState<Pestana>("orden");
  const [f, setF] = useState<Fert | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [intento, setIntento] = useState(0);
  const q = useAsync(() => api.fertilizacion(campoId), [campoId, intento]);
  useEffect(() => {
    if (q.data) setF(q.data);
  }, [q.data]);

  const mesActual = isoHoy().slice(0, 7);
  const grupos = useMemo(() => (f ? noCalza(f, bloques, mesActual) : []), [f, bloques, mesActual]);
  const nNoCalza = grupos.reduce((a, g) => a + g.filas.length, 0);

  /** Toda escritura devuelve la fertilización completa: se reemplaza de una. */
  const escribir = async (p: Promise<Fert>) => {
    try {
      setF(await p);
      setError(null);
    } catch {
      setError("No se pudo guardar — reintenta.");
    }
  };

  const pestanas: { id: Pestana; label: string }[] = [
    { id: "orden", label: "orden del día" },
    { id: "mes", label: "mes" },
    { id: "programa", label: "programa" },
    { id: "ajustes", label: "ajustes" },
    { id: "nocalza", label: nNoCalza ? `no calza ${nNoCalza}` : "no calza" },
  ];

  return (
    <Shell
      titulo="Fertilización"
      right={
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {pestanas.map((p) => (
            <button
              key={p.id}
              data-ayuda={`fert-tab-${p.id}`}
              onClick={() => setPestana(p.id)}
              style={{
                fontFamily: FONT_MONO,
                fontSize: 11,
                padding: "6px 12px",
                borderRadius: 3,
                cursor: "pointer",
                border: `1px solid ${pestana === p.id ? T.crop : T.line}`,
                background: pestana === p.id ? T.cropSoft : T.surface,
                color: pestana === p.id ? T.crop : p.id === "nocalza" && nNoCalza ? T.alert : T.inkSoft,
              }}
            >
              {p.label}
            </button>
          ))}
        </div>
      }
    >
      {error && (
        <div
          role="alert"
          style={{
            marginBottom: 12,
            fontFamily: FONT_SANS,
            fontSize: 12,
            color: T.alert,
          }}
        >
          {error}
        </div>
      )}
      {!f ? (
        <div
          style={{
            padding: 30,
            color: q.error ? T.alert : T.muted,
            fontFamily: FONT_SANS,
          }}
        >
          {q.error ? (
            <>
              No se pudo cargar la fertilización. <GhostButton onClick={() => setIntento((i) => i + 1)}>Reintentar</GhostButton>
            </>
          ) : (
            "Cargando…"
          )}
        </div>
      ) : f.productos.length === 0 && pestana !== "ajustes" ? (
        <div
          data-ayuda="fert-vacio"
          style={{
            padding: 30,
            fontFamily: FONT_SANS,
            fontSize: 13,
            color: T.inkSoft,
          }}
        >
          Todavía no hay productos ni programa. Impórtalos desde el libro de fertilización en{" "}
          <GhostButton onClick={() => setPestana("ajustes")}>ajustes</GhostButton>
        </div>
      ) : pestana === "orden" ? (
        <OrdenDelDia f={f} bloques={bloques} campoId={campoId} soloLectura={soloLectura} escribir={escribir} />
      ) : pestana === "mes" ? (
        <AvanceMes f={f} bloques={bloques} />
      ) : pestana === "programa" ? (
        <Programa f={f} bloques={bloques} campoId={campoId} soloLectura={soloLectura} escribir={escribir} />
      ) : pestana === "ajustes" ? (
        <Ajustes f={f} bloques={bloques} campoId={campoId} soloLectura={soloLectura} escribir={escribir} alImportar={setF} />
      ) : (
        <NoCalza grupos={grupos} />
      )}
    </Shell>
  );
}

/* ================================================================ orden del día */

function OrdenDelDia({
  f,
  bloques,
  campoId,
  soloLectura,
  escribir,
}: {
  f: Fert;
  bloques: Bloque[];
  campoId: string;
  soloLectura: boolean;
  escribir: (p: Promise<Fert>) => Promise<void>;
}) {
  const [fecha, setFecha] = useState(isoHoy());
  // Quién aplica hoy: se usa al marcar «aplicado» y se recuerda en este navegador.
  const claveAplicador = `corpia.fert.aplicador.${campoId}`;
  const [aplicadorDia, setAplicadorDiaEstado] = useState<string | null>(() => {
    try {
      return localStorage.getItem(claveAplicador);
    } catch {
      return null;
    }
  });
  const setAplicadorDia = (id: string | null) => {
    setAplicadorDiaEstado(id);
    try {
      if (id) localStorage.setItem(claveAplicador, id);
      else localStorage.removeItem(claveAplicador);
    } catch {
      /* sin almacenamiento */
    }
  };
  const activos = f.aplicadores.filter((x) => x.activo);
  const aplicadorHoy = activos.some((x) => x.id === aplicadorDia) ? aplicadorDia : null;
  const nombreAplicador = (id: string | null) => (id ? (f.aplicadores.find((x) => x.id === id)?.nombre ?? "") : "");

  // Plan de las semanas que quedan del mes: de ahí salen los bloques que riegan hoy
  // y cuántos riegos le quedan a cada uno para repartir lo pendiente.
  const finMes = `${fecha.slice(0, 7)}-31`;
  const planQ = useAsync(async () => {
    const lunesLista: string[] = [];
    for (let l = lunesDe(fecha); l <= finMes; l = sumarDias(l, 7)) lunesLista.push(l);
    const semanas = await Promise.all(lunesLista.map((l) => api.planSemana(campoId, l)));
    const porDia: Record<string, Record<string, number>> = {};
    for (const s of semanas) {
      s.dias.forEach((d, i) => {
        porDia[d] = {};
        for (const [id, h] of Object.entries(s.horas)) porDia[d][id] = h[i] ?? 0;
      });
    }
    return porDia;
  }, [campoId, fecha]);

  // Hora de cada bloque: la del programa diario guardado; si el día no tiene
  // programa, la que le daría el automático (lo mismo que se ve al abrirlo).
  const horasRiego = planQ.data?.[fecha] ?? {};
  const clavePlan = JSON.stringify(horasRiego);
  const progQ = useAsync(async () => {
    const prog = await api.programaDiario(campoId, fecha);
    if (prog.guardado || !planQ.data) return prog.turnos;
    const bloquesPorSector: Record<string, string[]> = {};
    for (const b of bloques) if ((horasRiego[b.id] ?? 0) > 0) (bloquesPorSector[b.sector] ??= []).push(b.codigo);
    if (!Object.keys(bloquesPorSector).length) return prog.turnos;
    const horas = prog.turnos.map((t) => t.horaInicio);
    const auto = await api.programaDiarioAuto(campoId, {
      fecha,
      bloquesPorSector,
      horasPorBloque: Object.fromEntries(bloques.map((b) => [b.codigo, horasRiego[b.id] ?? 0])),
      horas,
    });
    return auto.turnos.map((t) => ({ ...t, horaInicio: horas[t.orden] }));
  }, [campoId, fecha, clavePlan]);

  const horaDe = useMemo(() => {
    const out = new Map<string, string>();
    for (const t of progQ.data ?? []) for (const c of t.bloques) if (!out.has(c)) out.set(c, t.horaInicio);
    return out;
  }, [progQ.data]);

  const filas = useMemo(() => {
    const restantes = planQ.data ? contarRiegosRestantes(planQ.data, fecha) : undefined;
    const todas = ordenDelDia(f, bloques, horasRiego, fecha, restantes);
    // En el orden del programa: la madrugada va después de las 23:00.
    const horas = (progQ.data ?? []).map((t) => t.horaInicio);
    const posicion = (codigo: string) => (horaDe.has(codigo) ? horas.indexOf(horaDe.get(codigo)!) : 99);
    const clave = (x: FilaOrden) => `${String(posicion(x.bloque.codigo)).padStart(2, "0")}|${x.bloque.codigo}`;
    return todas.sort((a, b) => clave(a).localeCompare(clave(b)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f, bloques, clavePlan, planQ.data, fecha, horaDe]);
  const prohibida = useMemo(() => mezclaProhibida(filas), [filas]);

  const enOrden = filas.filter((x) => x.aplicacion);
  const sugeridas = filas.filter((x) => !x.aplicacion);
  const regando = bloques.filter((b) => (horasRiego[b.id] ?? 0) > 0).length;

  const entrada = (x: FilaOrden, dosis: number, real: number | null, aplicadorId?: string | null): FertAplicacionInput => ({
    bloqueId: x.bloque.id,
    productoId: x.producto.id,
    fecha,
    dosis,
    real,
    aplicadorId: aplicadorId !== undefined ? aplicadorId : (x.aplicacion?.aplicadorId ?? aplicadorHoy),
  });
  const guardar = (x: FilaOrden, dosis: number, real: number | null, aplicadorId?: string | null) =>
    escribir(api.guardarAplicacionesFert(campoId, [entrada(x, dosis, real, aplicadorId)]));
  const agregarTodo = () =>
    escribir(
      api.guardarAplicacionesFert(
        campoId,
        sugeridas.map((x) => entrada(x, x.sugerida, null)),
      ),
    );

  const cargando = planQ.loading || progQ.loading;
  const esMovil = useEsMovil();

  return (
    <Stack gap={14}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <div
          data-ayuda="fert-fecha"
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            flexWrap: "wrap",
          }}
        >
          <BotonFlecha onClick={() => setFecha(sumarDias(fecha, -1))} etiqueta="Día anterior">
            <ChevronLeft size={15} />
          </BotonFlecha>
          <div
            style={{
              minWidth: esMovil ? 0 : 200,
              flex: esMovil ? 1 : undefined,
              textAlign: "center",
            }}
          >
            <div
              style={{
                fontFamily: FONT_DISPLAY,
                fontSize: 14,
                fontWeight: 700,
                color: T.ink,
              }}
            >
              {fechaCompleta(fecha)}
            </div>
            <div style={{ fontFamily: FONT_MONO, fontSize: 10, color: T.muted }}>
              {regando} bloques riegan · {enOrden.length} en la orden
            </div>
          </div>
          <BotonFlecha onClick={() => setFecha(sumarDias(fecha, 1))} etiqueta="Día siguiente">
            <ChevronRight size={15} />
          </BotonFlecha>
          {!esMovil && (
            <input
              type="date"
              value={fecha}
              onChange={(e) => e.target.value && setFecha(e.target.value)}
              aria-label="Ir a una fecha"
              style={{
                fontFamily: FONT_MONO,
                fontSize: 11,
                color: T.ink,
                border: `1px solid ${T.line}`,
                borderRadius: 4,
                padding: "5px 7px",
                background: T.surface,
              }}
            />
          )}
        </div>
        <div
          style={{
            display: "flex",
            gap: 8,
            alignItems: "center",
            flexWrap: "wrap",
          }}
        >
          {!soloLectura && (
            <select
              data-ayuda="fert-aplicador"
              value={aplicadorHoy ?? ""}
              onChange={(e) => setAplicadorDia(e.target.value || null)}
              aria-label="Aplicador del día"
              style={{ ...selector, color: aplicadorHoy ? T.ink : T.muted }}
            >
              <option value="">aplicador…</option>
              {activos.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.nombre}
                </option>
              ))}
            </select>
          )}
          {!soloLectura && sugeridas.length > 0 && (
            <button data-ayuda="fert-agregar-todo" onClick={() => void agregarTodo()} style={botonVerde}>
              agregar todo a la orden
            </button>
          )}
          <span data-ayuda="fert-descargar" style={{ display: "inline-flex" }}>
            <GhostButton
              disabled={enOrden.length === 0}
              onClick={() =>
                void import("@/lib/exportarOrdenFert").then((m) =>
                  m.exportarOrdenFert(
                    fecha,
                    enOrden.map((x) => ({
                      hora: horaDe.get(x.bloque.codigo) ?? "",
                      cuenta: f.libro[x.bloque.id]?.cuenta ?? null,
                      bloque: x.bloque.codigo,
                      producto: x.producto.nombre,
                      dosis: textoTerreno(x.producto, x.aplicacion!.dosis ?? x.aplicacion!.real),
                      real: x.aplicacion!.real == null ? "" : textoTerreno(x.producto, x.aplicacion!.real),
                      aplicador: nombreAplicador(x.aplicacion!.aplicadorId),
                    })),
                  ),
                ).catch(avisarFalloDescarga)
              }
            >
              <Download size={12} /> descargar orden
            </GhostButton>
          </span>
        </div>
      </div>

      <div data-ayuda="fert-orden">
        <Section flush>
          {cargando ? (
            <div style={{ padding: 24, color: T.muted, fontFamily: FONT_SANS }}>Cargando…</div>
          ) : filas.length === 0 ? (
            <div
              style={{
                padding: 24,
                color: T.muted,
                fontFamily: FONT_SANS,
                fontSize: 12.5,
              }}
            >
              {regando === 0 ? "Sin riegos planificados este día." : "Los bloques que riegan hoy ya tienen cubierto el programa del mes."}
            </div>
          ) : esMovil ? (
            <ListaMovil
              filas={filas}
              horaDe={horaDe}
              cuentaDe={(id) => f.libro[id]?.cuenta ?? null}
              prohibida={prohibida}
              soloLectura={soloLectura}
              guardar={guardar}
              quitar={(id) => escribir(api.quitarAplicacionFert(campoId, id))}
              nombreAplicador={nombreAplicador}
            />
          ) : (
            <div className="tabla-desliza" style={{ overflowX: "auto" }}>
              <table style={{ borderCollapse: "collapse", width: "100%" }}>
                <thead>
                  <tr>
                    <th style={th}>Hora</th>
                    <th style={th}>Bloque</th>
                    <th style={th}>Cuenta</th>
                    <th style={th}>Producto</th>
                    <th style={th}>Dosis</th>
                    <th style={{ ...th, ...der }}>Mes</th>
                    <th style={th}>Aplicado</th>
                    <th style={th}>Aplicador</th>
                    <th style={th} />
                  </tr>
                </thead>
                <tbody>
                  {filas.map((x, i) => {
                    const nuevoBloque = i === 0 || filas[i - 1].bloque.id !== x.bloque.id;
                    return (
                      <FilaOrdenVista
                        key={`${x.bloque.id}-${x.producto.id}`}
                        x={x}
                        hora={nuevoBloque ? (horaDe.get(x.bloque.codigo) ?? "") : ""}
                        mostrarBloque={nuevoBloque}
                        cuenta={nuevoBloque ? (f.libro[x.bloque.id]?.cuenta ?? null) : null}
                        separador={nuevoBloque && i > 0}
                        estanque={prohibida.has(x.bloque.id) && x.producto.estanqueAparte}
                        soloLectura={soloLectura}
                        guardar={guardar}
                        quitar={(id) => escribir(api.quitarAplicacionFert(campoId, id))}
                        aplicadores={f.aplicadores}
                      />
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Section>
      </div>
    </Stack>
  );
}

type Guardar = (x: FilaOrden, dosis: number, real: number | null, aplicadorId?: string | null) => Promise<void>;

function FilaOrdenVista({
  x,
  hora,
  mostrarBloque,
  cuenta,
  separador,
  estanque,
  soloLectura,
  guardar,
  quitar,
  aplicadores,
}: {
  x: FilaOrden;
  hora: string;
  mostrarBloque: boolean;
  cuenta: number | null;
  separador: boolean;
  estanque: boolean;
  soloLectura: boolean;
  guardar: Guardar;
  quitar: (id: string) => Promise<void>;
  aplicadores: FertAplicador[];
}) {
  const a = x.aplicacion;
  const p = x.producto;
  const delLibro = a?.origen === "libro";
  const [borrador, setBorrador] = useState(x.sugerida);
  useEffect(() => setBorrador(x.sugerida), [x.sugerida]);
  const dosis = a ? (a.dosis ?? a.real ?? 0) : borrador;
  const editable = !soloLectura && !delLibro;
  const borde = separador ? { borderTop: `1px solid ${T.line}` } : {};

  return (
    <tr style={{ background: estanque ? T.alertSoft : a ? undefined : T.bg }}>
      <td style={{ ...td, ...borde, color: T.ink, fontWeight: 600 }}>{hora}</td>
      <td style={{ ...td, ...borde }}>{mostrarBloque && <CodigoBloque codigo={x.bloque.codigo} />}</td>
      <td style={{ ...td, ...borde, color: T.muted }}>{cuenta ?? ""}</td>
      <td
        style={{
          ...td,
          ...borde,
          fontFamily: FONT_SANS,
          color: a ? T.ink : T.muted,
        }}
      >
        {p.nombre}
        {estanque && (
          <span
            style={{
              marginLeft: 8,
              fontFamily: FONT_MONO,
              fontSize: 10,
              color: T.alert,
            }}
          >
            estanque aparte
          </span>
        )}
      </td>
      <td style={{ ...td, ...borde }}>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
          {editable && (a ? a.real == null : true) && (
            <MiniBoton etiqueta="Menos" onClick={() => (a ? void guardar(x, moverDosis(p, dosis, -1), null) : setBorrador(moverDosis(p, dosis, -1)))}>
              <Minus size={11} />
            </MiniBoton>
          )}
          <span
            style={{
              minWidth: 92,
              textAlign: "center",
              color: a ? T.ink : T.muted,
              fontWeight: a ? 600 : 400,
            }}
          >
            {delLibro ? "—" : textoTerreno(p, dosis)}
          </span>
          {editable && (a ? a.real == null : true) && (
            <MiniBoton etiqueta="Más" onClick={() => (a ? void guardar(x, moverDosis(p, dosis, 1), null) : setBorrador(moverDosis(p, dosis, 1)))}>
              <Plus size={11} />
            </MiniBoton>
          )}
        </div>
      </td>
      <td style={{ ...td, ...borde, ...der, color: T.muted }}>
        {r1(x.comprometido)} / {r1(x.total)} {p.unidad}
      </td>
      <td style={{ ...td, ...borde }}>
        {a?.real != null ? (
          <CantidadReal
            producto={p}
            valor={a.real}
            editable={editable}
            onCambiar={(v) => guardar(x, a.dosis ?? v, v)}
            sinRiego={a.riegoIcc === false}
          />
        ) : a && !soloLectura ? (
          <button onClick={() => void guardar(x, dosis, dosis)} style={botonVerde}>
            aplicado
          </button>
        ) : (
          ""
        )}
      </td>
      <td style={{ ...td, ...borde, fontFamily: FONT_SANS, color: T.muted }}>
        {a?.real != null && editable ? (
          <select
            value={a.aplicadorId ?? ""}
            onChange={(e) => void guardar(x, a.dosis ?? a.real!, a.real, e.target.value || null)}
            aria-label="Aplicador"
            style={{
              ...selector,
              padding: "3px 5px",
              fontSize: 11,
              color: a.aplicadorId ? T.ink : T.alert,
            }}
          >
            <option value="">sin aplicador</option>
            {aplicadores
              .filter((y) => y.activo || y.id === a.aplicadorId)
              .map((y) => (
                <option key={y.id} value={y.id}>
                  {y.nombre}
                </option>
              ))}
          </select>
        ) : a?.aplicadorId ? (
          (aplicadores.find((y) => y.id === a.aplicadorId)?.nombre ?? "")
        ) : (
          ""
        )}
      </td>
      <td style={{ ...td, ...borde, ...der }}>
        {!a && !soloLectura && x.sugerida > 0 ? (
          <button onClick={() => void guardar(x, borrador, null)} style={botonSuave}>
            agregar
          </button>
        ) : a && editable ? (
          <MiniBoton etiqueta="Quitar de la orden" onClick={() => void quitar(a.id)}>
            <X size={11} />
          </MiniBoton>
        ) : null}
      </td>
    </tr>
  );
}

/** En el teléfono: un bloque por tarjeta, una línea por producto, botones al alcance del dedo. */
function ListaMovil({
  filas,
  horaDe,
  cuentaDe,
  prohibida,
  soloLectura,
  guardar,
  quitar,
  nombreAplicador,
}: {
  filas: FilaOrden[];
  horaDe: Map<string, string>;
  cuentaDe: (id: string) => number | null;
  prohibida: Set<string>;
  soloLectura: boolean;
  guardar: Guardar;
  quitar: (id: string) => Promise<void>;
  nombreAplicador: (id: string | null) => string;
}) {
  const grupos: FilaOrden[][] = [];
  for (const x of filas) {
    const ultimo = grupos[grupos.length - 1];
    if (ultimo && ultimo[0].bloque.id === x.bloque.id) ultimo.push(x);
    else grupos.push([x]);
  }
  const grande: React.CSSProperties = {
    ...botonVerde,
    padding: "9px 14px",
    fontSize: 12,
  };
  return (
    <div>
      {grupos.map((g) => (
        <div key={g[0].bloque.id} style={{ padding: "10px 12px", borderBottom: `1px solid ${T.line}` }}>
          <div
            style={{
              display: "flex",
              alignItems: "baseline",
              gap: 10,
              marginBottom: 6,
            }}
          >
            <span
              style={{
                fontFamily: FONT_MONO,
                fontSize: 13,
                fontWeight: 600,
                color: T.ink,
              }}
            >
              {horaDe.get(g[0].bloque.codigo) ?? ""}
            </span>
            <CodigoBloque codigo={g[0].bloque.codigo} size={13} />
            <span style={{ fontFamily: FONT_MONO, fontSize: 11, color: T.faint }}>{cuentaDe(g[0].bloque.id) ?? ""}</span>
          </div>
          {g.map((x) => {
            const a = x.aplicacion;
            const delLibro = a?.origen === "libro";
            const dosis = a ? (a.dosis ?? a.real ?? 0) : x.sugerida;
            const estanque = prohibida.has(x.bloque.id) && x.producto.estanqueAparte;
            return (
              <div
                key={x.producto.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "6px 0",
                  background: estanque ? T.alertSoft : undefined,
                }}
              >
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontFamily: FONT_SANS,
                      fontSize: 13,
                      color: a ? T.ink : T.muted,
                    }}
                  >
                    {x.producto.nombre}
                  </div>
                  <div
                    style={{
                      fontFamily: FONT_MONO,
                      fontSize: 12.5,
                      fontWeight: 600,
                      color: a ? T.ink : T.muted,
                    }}
                  >
                    {delLibro ? "" : textoTerreno(x.producto, dosis)}
                    {estanque && <span style={{ marginLeft: 8, fontSize: 10, color: T.alert }}>estanque aparte</span>}
                  </div>
                  {a?.real != null && (
                    <div
                      style={{
                        fontFamily: FONT_SANS,
                        fontSize: 11,
                        color: T.muted,
                      }}
                    >
                      {nombreAplicador(a.aplicadorId) || "sin aplicador"}
                    </div>
                  )}
                </div>
                {a?.real != null ? (
                  <CantidadReal
                    producto={x.producto}
                    valor={a.real}
                    editable={!soloLectura && !delLibro}
                    onCambiar={(v) => guardar(x, a.dosis ?? v, v)}
                    sinRiego={a.riegoIcc === false}
                  />
                ) : soloLectura ? null : a ? (
                  <>
                    <button onClick={() => void guardar(x, dosis, dosis)} style={grande}>
                      aplicado
                    </button>
                    <MiniBoton etiqueta="Quitar de la orden" onClick={() => void quitar(a.id)}>
                      <X size={12} />
                    </MiniBoton>
                  </>
                ) : (
                  <button onClick={() => void guardar(x, x.sugerida, null)} style={{ ...botonSuave, padding: "8px 14px", fontSize: 12 }}>
                    agregar
                  </button>
                )}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

function CantidadReal({
  producto,
  valor,
  editable,
  onCambiar,
  sinRiego,
}: {
  producto: FertProducto;
  valor: number;
  editable: boolean;
  onCambiar: (v: number) => Promise<void>;
  sinRiego: boolean;
}) {
  const [txt, setTxt] = useState(String(valor).replace(".", ","));
  useEffect(() => setTxt(String(valor).replace(".", ",")), [valor]);
  const color = sinRiego ? T.alert : T.crop;
  return (
    <span
      style={{ display: "inline-flex", alignItems: "center", gap: 5, color }}
      title={sinRiego ? "el ICC no registra riego del bloque ese día" : undefined}
    >
      {editable ? (
        <input
          value={txt}
          inputMode="decimal"
          aria-label="Cantidad aplicada"
          onChange={(e) => setTxt(e.target.value)}
          onBlur={() => {
            const v = Number(txt.replace(",", "."));
            if (Number.isFinite(v) && v > 0 && v !== valor) void onCambiar(v);
            else setTxt(String(valor).replace(".", ","));
          }}
          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
          style={{
            width: 54,
            fontFamily: FONT_MONO,
            fontSize: 11.5,
            color,
            textAlign: "right",
            border: `1px solid ${T.line}`,
            borderRadius: 3,
            padding: "3px 5px",
          }}
        />
      ) : (
        <span style={{ fontWeight: 600 }}>{String(valor).replace(".", ",")}</span>
      )}
      <span>{producto.unidad}</span>
      {sinRiego && <span style={{ fontSize: 10 }}>sin riego ICC</span>}
    </span>
  );
}

/* ================================================================ mes */

function AvanceMes({ f, bloques }: { f: Fert; bloques: Bloque[] }) {
  const hoyMes = isoHoy().slice(0, 7);
  const [mes, setMes] = useState(f.meses.includes(hoyMes) ? hoyMes : f.meses[0]);
  const productos = f.productos.filter((p) => bloques.some((b) => totalMes(f, b, p, mes) > 0 || avance(f, b, p, mes).aplicado > 0));
  const orden = [...bloques].sort((a, b) =>
    sectorFert(a) === sectorFert(b) ? a.codigo.localeCompare(b.codigo) : sectorFert(a) === "adulto" ? -1 : 1,
  );
  const totales = productos.map((p) => {
    let total = 0;
    let aplicado = 0;
    for (const b of bloques) {
      const av = avance(f, b, p, mes);
      total += av.total;
      aplicado += av.aplicado;
    }
    return { total, aplicado };
  });

  return (
    <Stack gap={14}>
      <div>
        <select value={mes} onChange={(e) => setMes(e.target.value)} aria-label="Mes" style={selector}>
          {f.meses.map((m) => (
            <option key={m} value={m}>
              {nombreMes(m)}
            </option>
          ))}
        </select>
      </div>
      <div data-ayuda="fert-mes">
        <Section flush>
          <div className="tabla-desliza" style={{ overflowX: "auto", maxHeight: "70vh" }}>
            <table
              style={{
                borderCollapse: "separate",
                borderSpacing: 0,
                width: "100%",
              }}
            >
              <thead>
                <tr>
                  <th
                    style={{
                      ...th,
                      position: "sticky",
                      top: 0,
                      left: 0,
                      zIndex: 2,
                    }}
                  >
                    Bloque
                  </th>
                  <th style={{ ...th, position: "sticky", top: 0 }}>Cuenta</th>
                  {productos.map((p) => (
                    <th key={p.id} style={{ ...th, ...der, position: "sticky", top: 0 }}>
                      {p.nombre} <span style={{ color: T.faint }}>{p.unidad}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {orden.map((b, i) => {
                  const corte = i > 0 && sectorFert(orden[i - 1]) !== sectorFert(b);
                  const borde = corte ? { borderTop: `1px solid ${T.line}` } : {};
                  return (
                    <tr key={b.id}>
                      <td
                        style={{
                          ...td,
                          ...borde,
                          position: "sticky",
                          left: 0,
                          background: T.surface,
                        }}
                      >
                        <CodigoBloque codigo={b.codigo} />
                      </td>
                      <td style={{ ...td, ...borde, color: T.muted }}>{f.libro[b.id]?.cuenta ?? ""}</td>
                      {productos.map((p) => {
                        const av = avance(f, b, p, mes);
                        return (
                          <td key={p.id} style={{ ...td, ...borde, ...der }}>
                            <CeldaAvance aplicado={av.aplicado} total={av.total} />
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
                <tr>
                  <td
                    style={{
                      ...td,
                      fontWeight: 600,
                      color: T.ink,
                      borderTop: `1px solid ${T.line}`,
                      position: "sticky",
                      left: 0,
                      background: T.surface,
                    }}
                  >
                    Total
                  </td>
                  <td style={{ ...td, borderTop: `1px solid ${T.line}` }} />
                  {totales.map((t, i) => (
                    <td
                      key={productos[i].id}
                      style={{
                        ...td,
                        ...der,
                        borderTop: `1px solid ${T.line}`,
                        fontWeight: 600,
                      }}
                    >
                      <CeldaAvance aplicado={t.aplicado} total={t.total} redondear />
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </Section>
      </div>
    </Stack>
  );
}

function CeldaAvance({ aplicado, total, redondear }: { aplicado: number; total: number; redondear?: boolean }) {
  if (total <= 0 && aplicado <= 0) return <span style={{ color: T.faint }}>·</span>;
  const pct = total > 0 ? aplicado / total : 2;
  const color = aplicado <= 0 ? T.faint : pct > 1.1 ? T.water : pct >= 0.9 ? T.crop : T.soil;
  const fmt = redondear ? r0 : r1;
  return (
    <span>
      <span style={{ color, fontWeight: 600 }}>{fmt(aplicado)}</span>
      <span style={{ color: T.faint }}> / {fmt(total)}</span>
    </span>
  );
}

/* ================================================================ programa */

function Programa({
  f,
  bloques,
  campoId,
  soloLectura,
  escribir,
}: {
  f: Fert;
  bloques: Bloque[];
  campoId: string;
  soloLectura: boolean;
  escribir: (p: Promise<Fert>) => Promise<void>;
}) {
  const [sector, setSector] = useState<FertSector>("adulto");
  const delSector = bloques.filter((b) => sectorFert(b) === sector);
  const ha = delSector.reduce((a, b) => a + (b.superficieHa ?? 0), 0);
  const activos = f.productos.filter((p) => p.activo);
  const productos = activos.filter((p) => f.meses.some((m) => (f.programa[sector][m]?.[p.id] ?? 0) > 0));
  const otros = activos.filter((p) => !productos.includes(p));

  return (
    <Stack gap={14}>
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          flexWrap: "wrap",
        }}
      >
        <select value={sector} onChange={(e) => setSector(e.target.value as FertSector)} aria-label="Sector" style={selector}>
          <option value="adulto">Adulto 3x3</option>
          <option value="clonal">Clonal</option>
        </select>
        <span style={{ fontFamily: FONT_MONO, fontSize: 11, color: T.muted }}>
          {delSector.length} bloques · {r1(ha)} ha
        </span>
      </div>

      <div data-ayuda="fert-dosis">
        <Section title="Dosis por hectárea" flush>
          <div className="tabla-desliza" style={{ overflowX: "auto" }}>
            <table style={{ borderCollapse: "collapse", width: "100%" }}>
              <thead>
                <tr>
                  <th style={th}>Producto</th>
                  <th style={th}>Unidad</th>
                  {f.meses.map((m) => (
                    <th key={m} style={{ ...th, ...der }}>
                      {nombreMes(m).slice(0, 3)}
                    </th>
                  ))}
                  <th style={{ ...th, ...der }}>Temporada</th>
                  <th style={{ ...th, ...der }}>Riegos/mes</th>
                </tr>
              </thead>
              <tbody>
                {[...productos, ...otros].map((p) => {
                  const temporada = f.meses.reduce((a, m) => a + (f.programa[sector][m]?.[p.id] ?? 0), 0);
                  return (
                    <tr key={p.id}>
                      <td
                        style={{
                          ...td,
                          fontFamily: FONT_SANS,
                          color: productos.includes(p) ? T.ink : T.faint,
                        }}
                      >
                        {p.nombre}
                      </td>
                      <td style={{ ...td, color: T.muted }}>{p.unidadPrograma}</td>
                      {f.meses.map((m) => (
                        <td key={m} style={{ ...td, ...der, padding: "3px 4px" }}>
                          <NumeroEditable
                            valor={f.programa[sector][m]?.[p.id] ?? null}
                            editable={!soloLectura}
                            onCambiar={(v) =>
                              escribir(
                                api.guardarProgramaFert(campoId, {
                                  sector,
                                  mes: m,
                                  productoId: p.id,
                                  dosis: v,
                                }),
                              )
                            }
                          />
                        </td>
                      ))}
                      <td style={{ ...td, ...der, color: T.ink, fontWeight: 600 }}>{temporada > 0 ? r0(temporada) : ""}</td>
                      <td style={{ ...td, ...der, padding: "3px 4px" }}>
                        {p.topeKgHaMm != null ? (
                          <span style={{ color: T.muted }}>{p.topeKgHaMm} kg/ha·mm</span>
                        ) : (
                          <NumeroEditable
                            valor={p.riegos}
                            editable={!soloLectura}
                            onCambiar={(v) =>
                              v && v > 0
                                ? escribir(
                                    api.guardarAjustesFert(campoId, {
                                      productos: f.productos.map((x) => (x.id === p.id ? { ...x, riegos: Math.round(v) } : x)),
                                    }),
                                  )
                                : Promise.resolve()
                            }
                          />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Section>
      </div>

      <div data-ayuda="fert-pedido">
        <Section title={`Pedido del mes · ${r1(ha)} ha`} flush>
          <div className="tabla-desliza" style={{ overflowX: "auto" }}>
            <table style={{ borderCollapse: "collapse", width: "100%" }}>
              <thead>
                <tr>
                  <th style={th}>Producto</th>
                  <th style={th}>Unidad</th>
                  {f.meses.map((m) => (
                    <th key={m} style={{ ...th, ...der }}>
                      {nombreMes(m).slice(0, 3)}
                    </th>
                  ))}
                  <th style={{ ...th, ...der }}>Temporada</th>
                </tr>
              </thead>
              <tbody>
                {productos.map((p) => {
                  const porMes = f.meses.map((m) => delSector.reduce((a, b) => a + totalMes(f, b, p, m), 0));
                  return (
                    <tr key={p.id}>
                      <td style={{ ...td, fontFamily: FONT_SANS, color: T.ink }}>{p.nombre}</td>
                      <td style={{ ...td, color: T.muted }}>{p.unidad}</td>
                      {porMes.map((v, i) => (
                        <td key={f.meses[i]} style={{ ...td, ...der }}>
                          {v > 0 ? (p.unidad === "L" && v < 100 ? r1(v) : r0(v)) : ""}
                        </td>
                      ))}
                      <td style={{ ...td, ...der, color: T.ink, fontWeight: 600 }}>{r0(porMes.reduce((a, v) => a + v, 0))}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Section>
      </div>
    </Stack>
  );
}

function NumeroEditable({ valor, editable, onCambiar }: { valor: number | null; editable: boolean; onCambiar: (v: number | null) => Promise<void> }) {
  const aTexto = (v: number | null) => (v == null ? "" : String(v).replace(".", ","));
  const [txt, setTxt] = useState(aTexto(valor));
  useEffect(() => setTxt(aTexto(valor)), [valor]);
  if (!editable) return <span>{aTexto(valor)}</span>;
  return (
    <input
      value={txt}
      inputMode="decimal"
      onChange={(e) => setTxt(e.target.value)}
      onBlur={() => {
        const limpio = txt.trim().replace(",", ".");
        const v = limpio === "" ? null : Number(limpio);
        if (v !== null && (!Number.isFinite(v) || v < 0)) return setTxt(aTexto(valor));
        if (v !== valor) void onCambiar(v);
      }}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      style={{
        width: 58,
        fontFamily: FONT_MONO,
        fontSize: 11.5,
        color: T.ink,
        textAlign: "right",
        border: `1px solid transparent`,
        borderRadius: 3,
        padding: "4px 5px",
        background: "transparent",
      }}
      onFocus={(e) => (e.currentTarget.style.borderColor = T.line)}
      onBlurCapture={(e) => (e.currentTarget.style.borderColor = "transparent")}
    />
  );
}

/* ================================================================ ajustes */

const UNIDADES_DOSIS: FertProducto["unidadPrograma"][] = ["kg/ha", "L/ha", "cc/ha"];

/**
 * Importar el libro de fertilización (.xlsx): programa, productos, aplicadores, cuentas y lo
 * aplicado. Reemplaza lo importado antes; lo anotado en la app se conserva. Misma regla que el
 * backend: administrador, o administrador de campo en sus campos. Devuelve el botón (va en la
 * cabecera de Productos) y el aviso del resultado (solo cuando hay algo que decir).
 */
function useImportarLibro(campoId: string, vacio: boolean, alImportar: (f: Fert) => void) {
  const { usuario } = useAuth();
  const puede = usuario?.rol === "admin" || (usuario?.rol === "admin_campo" && usuario.camposAsignados.includes(campoId));
  const entrada = useRef<HTMLInputElement>(null);
  const [subiendo, setSubiendo] = useState(false);
  const [resultado, setResultado] = useState<ResultadoImportacionFert | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!puede) return { boton: null, aviso: null };

  const subir = async (archivo: File | undefined) => {
    if (!archivo) return;
    if (!vacio && !window.confirm("Se reemplaza lo importado del libro en esa misma temporada (las anteriores y lo anotado en la app se conservan). ¿Seguir?")) return;
    setSubiendo(true);
    setError(null);
    setResultado(null);
    try {
      const r = await api.importarLibroFert(campoId, archivo);
      setResultado(r);
      alImportar(r.datos);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSubiendo(false);
    }
  };

  const boton = (
    <span data-ayuda="fert-libro" style={{ display: "inline-flex" }}>
      <input
        ref={entrada}
        type="file"
        accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        aria-label="Archivo del libro de fertilización"
        style={{ display: "none" }}
        onChange={(e) => {
          const archivo = e.target.files?.[0];
          e.target.value = ""; // permite volver a elegir el mismo archivo
          void subir(archivo);
        }}
      />
      <GhostButton onClick={() => entrada.current?.click()} disabled={subiendo}>
        <Upload size={13} aria-hidden style={{ marginRight: 5, verticalAlign: -2 }} />
        {subiendo ? "importando…" : "importar libro (.xlsx)"}
      </GhostButton>
    </span>
  );

  const caja: React.CSSProperties = { padding: "10px 14px", fontFamily: FONT_SANS, fontSize: 13, borderRadius: 6, lineHeight: 1.5 };
  const aviso = error ? (
    <div role="alert" style={{ ...caja, color: T.alert, background: T.alertSoft }}>
      {error}
    </div>
  ) : resultado ? (
    <div role="status" style={{ ...caja, color: T.inkSoft, background: T.surface, border: `1px solid ${T.line}` }}>
      Libro importado: {resultado.dosis} dosis del programa, {resultado.aplicaciones} aplicaciones
      {resultado.productos > 0 && `, ${resultado.productos} productos nuevos`}
      {resultado.aplicadores > 0 && `, ${resultado.aplicadores} aplicadores nuevos`}.
      {resultado.sinBloque.length > 0 && (
        <div style={{ color: T.alert }}>No existen en el campo (no se importaron): {resultado.sinBloque.join(", ")}</div>
      )}
    </div>
  ) : null;

  return { boton, aviso };
}

function Ajustes({
  f,
  bloques,
  campoId,
  soloLectura,
  escribir,
  alImportar,
}: {
  f: Fert;
  bloques: Bloque[];
  campoId: string;
  soloLectura: boolean;
  escribir: (p: Promise<Fert>) => Promise<void>;
  alImportar: (f: Fert) => void;
}) {
  const productos = f.productos.filter((p) => p.activo);
  const libro = useImportarLibro(campoId, f.productos.length === 0, alImportar);
  const guardarProductos = (lista: FertProducto[]) => escribir(api.guardarAjustesFert(campoId, { productos: lista }));
  const cambiarProducto = (id: string, cambio: Partial<FertProducto>) =>
    guardarProductos(f.productos.map((p) => (p.id === id ? { ...p, ...cambio } : p)));
  const [nuevoProducto, setNuevoProducto] = useState("");
  const agregarProducto = () => {
    const nombre = nuevoProducto.trim();
    if (!nombre) return;
    setNuevoProducto("");
    void guardarProductos([
      ...f.productos,
      {
        id: `p-${Date.now().toString(36)}`,
        nombre,
        unidad: "kg",
        unidadPrograma: "kg/ha",
        densidad: null,
        sacoKg: 25,
        paso: 1,
        topeKgHaMm: null,
        riegos: 1,
        estanqueAparte: false,
        precio: null,
        activo: true,
      },
    ]);
  };

  const aplicadores = f.aplicadores.filter((x) => x.activo);
  const guardarAplicadores = (lista: FertAplicador[]) => escribir(api.guardarAjustesFert(campoId, { aplicadores: lista }));
  const [nuevoAplicador, setNuevoAplicador] = useState("");
  const agregarAplicador = () => {
    const nombre = nuevoAplicador.trim();
    if (!nombre) return;
    // Si ya existía (aunque se haya eliminado), vuelve a la lista con su historial.
    const previo = f.aplicadores.find((x) => x.nombre.toLowerCase() === nombre.toLowerCase());
    setNuevoAplicador("");
    void guardarAplicadores(
      previo
        ? f.aplicadores.map((x) => (x.id === previo.id ? { ...x, activo: true } : x))
        : [...f.aplicadores, { id: `a-${Date.now().toString(36)}`, nombre, activo: true }],
    );
  };

  const orden = [...bloques].sort((a, b) =>
    sectorFert(a) === sectorFert(b) ? a.codigo.localeCompare(b.codigo) : sectorFert(a) === "adulto" ? -1 : 1,
  );
  const celda: React.CSSProperties = { ...td, padding: "3px 6px" };
  const mini: React.CSSProperties = {
    ...selector,
    padding: "3px 5px",
    fontSize: 11,
  };

  return (
    <Stack gap={14}>
      {libro.aviso}
      <div data-ayuda="fert-productos">
        <Section title="Productos" right={libro.boton} flush>
          <div className="tabla-desliza" style={{ overflowX: "auto" }}>
            <table style={{ borderCollapse: "collapse", width: "100%" }}>
              <thead>
                <tr>
                  <th style={th}>Nombre</th>
                  <th style={th}>Dosis en</th>
                  <th style={th}>Se aplica en</th>
                  <th style={{ ...th, ...der }}>Densidad kg/L</th>
                  <th style={{ ...th, ...der }}>Saco kg</th>
                  <th style={{ ...th, ...der }}>Riegos/mes</th>
                  <th style={{ ...th, ...der }}>Tope kg/ha·mm</th>
                  <th style={th}>Estanque aparte</th>
                  <th style={th} />
                </tr>
              </thead>
              <tbody>
                {productos.map((p) => (
                  <tr key={p.id}>
                    <td style={celda}>
                      <TextoEditable valor={p.nombre} editable={!soloLectura} ancho={170} onCambiar={(v) => cambiarProducto(p.id, { nombre: v })} />
                    </td>
                    <td style={celda}>
                      <select
                        disabled={soloLectura}
                        value={p.unidadPrograma}
                        onChange={(e) =>
                          void cambiarProducto(p.id, {
                            unidadPrograma: e.target.value as FertProducto["unidadPrograma"],
                          })
                        }
                        aria-label="Unidad de la dosis"
                        style={mini}
                      >
                        {UNIDADES_DOSIS.map((u) => (
                          <option key={u} value={u}>
                            {u}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td style={celda}>
                      <select
                        disabled={soloLectura}
                        value={p.unidad}
                        onChange={(e) => {
                          const unidad = e.target.value as FertProducto["unidad"];
                          void cambiarProducto(p.id, {
                            unidad,
                            paso: unidad === "kg" ? 1 : 0.1,
                            sacoKg: unidad === "kg" ? p.sacoKg : null,
                          });
                        }}
                        aria-label="Unidad de aplicación"
                        style={mini}
                      >
                        <option value="kg">kg</option>
                        <option value="L">litros</option>
                      </select>
                    </td>
                    <td style={{ ...celda, ...der }}>
                      <NumeroEditable
                        valor={p.densidad}
                        editable={!soloLectura}
                        onCambiar={(v) =>
                          cambiarProducto(p.id, {
                            densidad: v && v > 0 ? v : null,
                          })
                        }
                      />
                    </td>
                    <td style={{ ...celda, ...der }}>
                      {p.unidad === "kg" ? (
                        <NumeroEditable
                          valor={p.sacoKg}
                          editable={!soloLectura}
                          onCambiar={(v) =>
                            cambiarProducto(p.id, {
                              sacoKg: v && v > 0 ? v : null,
                            })
                          }
                        />
                      ) : (
                        <span style={{ color: T.faint }}>·</span>
                      )}
                    </td>
                    <td style={{ ...celda, ...der }}>
                      <NumeroEditable
                        valor={p.riegos}
                        editable={!soloLectura}
                        onCambiar={(v) => (v && v > 0 ? cambiarProducto(p.id, { riegos: Math.round(v) }) : Promise.resolve())}
                      />
                    </td>
                    <td style={{ ...celda, ...der }}>
                      <NumeroEditable
                        valor={p.topeKgHaMm}
                        editable={!soloLectura}
                        onCambiar={(v) =>
                          cambiarProducto(p.id, {
                            topeKgHaMm: v && v > 0 ? v : null,
                          })
                        }
                      />
                    </td>
                    <td style={celda}>
                      <input
                        type="checkbox"
                        disabled={soloLectura}
                        checked={p.estanqueAparte}
                        onChange={(e) =>
                          void cambiarProducto(p.id, {
                            estanqueAparte: e.target.checked,
                          })
                        }
                        aria-label="Estanque aparte"
                      />
                    </td>
                    <td style={{ ...celda, ...der }}>
                      {!soloLectura && (
                        <MiniBoton etiqueta={`Eliminar ${p.nombre}`} onClick={() => void cambiarProducto(p.id, { activo: false })}>
                          <Trash2 size={11} />
                        </MiniBoton>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!soloLectura && <Agregar valor={nuevoProducto} onCambiar={setNuevoProducto} onAgregar={agregarProducto} placeholder="nuevo producto" />}
        </Section>
      </div>

      <div
        className="rejilla-movil"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
          gap: 14,
          alignItems: "start",
        }}
      >
        <div data-ayuda="fert-aplicadores">
          <Section title="Aplicadores" flush>
            <table style={{ borderCollapse: "collapse", width: "100%" }}>
              <tbody>
                {aplicadores.map((x) => (
                  <tr key={x.id}>
                    <td style={celda}>
                      <TextoEditable
                        valor={x.nombre}
                        editable={!soloLectura}
                        ancho={220}
                        onCambiar={(v) => guardarAplicadores(f.aplicadores.map((y) => (y.id === x.id ? { ...y, nombre: v } : y)))}
                      />
                    </td>
                    <td style={{ ...celda, ...der, width: 40 }}>
                      {!soloLectura && (
                        <MiniBoton
                          etiqueta={`Eliminar ${x.nombre}`}
                          onClick={() => void guardarAplicadores(f.aplicadores.map((y) => (y.id === x.id ? { ...y, activo: false } : y)))}
                        >
                          <Trash2 size={11} />
                        </MiniBoton>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!soloLectura && (
              <Agregar valor={nuevoAplicador} onCambiar={setNuevoAplicador} onAgregar={agregarAplicador} placeholder="nombre del aplicador" />
            )}
          </Section>
        </div>

        <div data-ayuda="fert-cuentas">
          <Section title="Cuentas contables" flush>
            <div className="tabla-desliza" style={{ overflowY: "auto", maxHeight: 420 }}>
              <table
                style={{
                  borderCollapse: "separate",
                  borderSpacing: 0,
                  width: "100%",
                }}
              >
                <thead>
                  <tr>
                    <th style={{ ...th, position: "sticky", top: 0 }}>Bloque</th>
                    <th style={{ ...th, ...der, position: "sticky", top: 0 }}>ha</th>
                    <th style={{ ...th, ...der, position: "sticky", top: 0 }}>Cuenta</th>
                  </tr>
                </thead>
                <tbody>
                  {orden.map((b) => (
                    <tr key={b.id}>
                      <td style={celda}>
                        <CodigoBloque codigo={b.codigo} />
                      </td>
                      <td style={{ ...celda, ...der, color: T.muted }}>{r1(b.superficieHa ?? 0)}</td>
                      <td style={{ ...celda, ...der }}>
                        <NumeroEditable
                          valor={f.libro[b.id]?.cuenta ?? null}
                          editable={!soloLectura}
                          onCambiar={(v) =>
                            escribir(
                              api.guardarAjustesFert(campoId, {
                                cuentas: {
                                  [b.id]: v == null ? null : Math.round(v),
                                },
                              }),
                            )
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Section>
        </div>
      </div>
    </Stack>
  );
}

function TextoEditable({
  valor,
  editable,
  ancho,
  onCambiar,
}: {
  valor: string;
  editable: boolean;
  ancho: number;
  onCambiar: (v: string) => Promise<void>;
}) {
  const [txt, setTxt] = useState(valor);
  useEffect(() => setTxt(valor), [valor]);
  if (!editable) return <span style={{ fontFamily: FONT_SANS, color: T.ink }}>{valor}</span>;
  return (
    <input
      value={txt}
      onChange={(e) => setTxt(e.target.value)}
      onBlur={() => {
        const v = txt.trim();
        if (v && v !== valor) void onCambiar(v);
        else setTxt(valor);
      }}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      style={{
        width: ancho,
        maxWidth: "100%",
        fontFamily: FONT_SANS,
        fontSize: 12,
        color: T.ink,
        border: `1px solid ${T.lineSoft}`,
        borderRadius: 3,
        padding: "4px 6px",
        background: T.surface,
      }}
    />
  );
}

function Agregar({
  valor,
  onCambiar,
  onAgregar,
  placeholder,
}: {
  valor: string;
  onCambiar: (v: string) => void;
  onAgregar: () => void;
  placeholder: string;
}) {
  return (
    <div
      style={{
        display: "flex",
        gap: 6,
        padding: "10px 12px",
        borderTop: `1px solid ${T.lineSoft}`,
      }}
    >
      <input
        value={valor}
        onChange={(e) => onCambiar(e.target.value)}
        onKeyDown={(e) => e.key === "Enter" && onAgregar()}
        placeholder={placeholder}
        aria-label={placeholder}
        style={{
          flex: 1,
          maxWidth: 260,
          fontFamily: FONT_SANS,
          fontSize: 12,
          color: T.ink,
          border: `1px solid ${T.line}`,
          borderRadius: 3,
          padding: "5px 8px",
        }}
      />
      <button onClick={onAgregar} disabled={!valor.trim()} style={{ ...botonSuave, opacity: valor.trim() ? 1 : 0.5 }}>
        agregar
      </button>
    </div>
  );
}

/* ================================================================ no calza */

function NoCalza({ grupos }: { grupos: ReturnType<typeof noCalza> }) {
  if (grupos.length === 0) return <div style={{ padding: 24, color: T.muted, fontFamily: FONT_SANS }}>Todo calza.</div>;
  return (
    <div
      data-ayuda="fert-nocalza"
      style={{
        display: "grid",
        gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))",
        gap: 14,
        alignItems: "start",
      }}
    >
      {grupos.map((g) => (
        <Section key={g.id} title={`${g.titulo} · ${g.filas.length}`} flush>
          <div className="tabla-desliza" style={{ overflowX: "auto", maxHeight: 360 }}>
            <table style={{ borderCollapse: "collapse", width: "100%" }}>
              <thead>
                <tr>
                  {g.columnas.map((c) => (
                    <th key={c} style={th}>
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {g.filas.map((fila, i) => (
                  <tr key={i}>
                    {fila.map((c, j) => (
                      <td key={j} style={{ ...td, color: j === 0 ? T.ink : T.inkSoft }}>
                        {c}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      ))}
    </div>
  );
}

/* ================================================================ piezas */

const botonVerde: React.CSSProperties = {
  fontFamily: FONT_MONO,
  fontSize: 11,
  fontWeight: 600,
  color: "#fff",
  background: T.crop,
  border: "none",
  borderRadius: 3,
  padding: "5px 11px",
  cursor: "pointer",
};
const botonSuave: React.CSSProperties = {
  fontFamily: FONT_MONO,
  fontSize: 11,
  color: T.crop,
  background: T.cropSoft,
  border: `1px solid ${T.crop}`,
  borderRadius: 3,
  padding: "4px 10px",
  cursor: "pointer",
};
const selector: React.CSSProperties = {
  fontFamily: FONT_MONO,
  fontSize: 11.5,
  color: T.ink,
  background: T.surface,
  border: `1px solid ${T.line}`,
  borderRadius: 4,
  padding: "6px 9px",
};

function BotonFlecha({ children, onClick, etiqueta }: { children: React.ReactNode; onClick: () => void; etiqueta: string }) {
  return (
    <button
      className="btn-ghost"
      onClick={onClick}
      aria-label={etiqueta}
      style={{
        display: "grid",
        placeItems: "center",
        width: 28,
        height: 28,
        border: `1px solid ${T.line}`,
        borderRadius: 5,
        background: T.surface,
        color: T.inkSoft,
        cursor: "pointer",
      }}
    >
      {children}
    </button>
  );
}

function MiniBoton({ children, onClick, etiqueta }: { children: React.ReactNode; onClick: () => void; etiqueta: string }) {
  return (
    <button
      className="btn-ghost"
      onClick={onClick}
      aria-label={etiqueta}
      title={etiqueta}
      style={{
        display: "grid",
        placeItems: "center",
        width: 22,
        height: 22,
        border: `1px solid ${T.line}`,
        borderRadius: 3,
        background: T.surface,
        color: T.inkSoft,
        cursor: "pointer",
        padding: 0,
      }}
    >
      {children}
    </button>
  );
}
