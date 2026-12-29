/**
 * Programación diaria de un día concreto: qué bloque abre en cada turno, por
 * sector, sin salirse de la ventana de caudal del sistema (68-82 L/s). Se
 * abre al hacer clic en el encabezado de un día de la grilla.
 *
 * Son 24 turnos de una hora desde que parte el riego (08:00, o cuando termina
 * el del día anterior si pasó de medianoche), con a lo más un bloque por sector
 * en cada uno. Un bloque se repite tantas horas seguidas como riega. Se puede
 * cambiar a qué hora parte el día y la hora de cada turno, y queda guardado con
 * él. Además se edita qué bloque va en cada turno×sector: a mano (arrastrando
 * el riego entre turnos, o eligiendo del combo) o con "planificar automático"
 * (todos los sectores, incluido el Clonal). Si el día no tiene
 * programa guardado, arranca ya relleno con lo que quedó planificado esa
 * semana en la grilla (`planDeFecha`). Se guarda aparte del plan
 * semanal — es un documento operativo distinto — y se puede descargar en
 * Excel. Para sacar un bloque, se arrastra fuera de una celda válida y se
 * elige quitarlo o mandarlo a otro día. Ver PLANIFICACION_DISEÑO.md
 * (programa diario).
 */
import { Fragment, useEffect, useMemo, useState } from "react";
import { ChevronDown, Download, Wand2, X } from "lucide-react";
import { FONT_DISPLAY, FONT_MONO, FONT_SANS, T } from "@/design/tokens";
import { GhostButton } from "@/design/primitives";
import type { Bloque } from "@/api";
import { CAUDAL_MAX_LS, CAUDAL_MIN_LS, INICIO_DIA, VENTANA_FIN, VENTANA_INICIO } from "@/api";
import { fechaCompleta, sumarDias } from "@/lib/semana";
import { diaDeTurno, turnosDeRiego } from "@/lib/programaDiario";
import { horasPuestas, tramoDe } from "@/lib/riegosDia";
import { logoUrl } from "@/lib/logo";
import type { Grupo } from "./planUtils";
import { useProgramaDiario, type PlanDeFecha, type TurnoEditor } from "./hooks/useProgramaDiario";
import { useCampo } from "@/context/CampoProvider";
import { useEsMovil } from "@/lib/usePantalla";
import { avisarFalloDescarga } from "@/lib/falloDescarga";
import { descartarCambios } from "@/lib/descartarCambios";

type Arrastre = { codigo: string; sector: string; orden: number };

export function ProgramaDiarioPopover({
  campoId,
  campoNombre,
  fecha,
  bloques,
  sectores,
  planDeFecha,
  onMoverEntreDias,
  onCerrar,
}: {
  campoId: string;
  campoNombre: string;
  fecha: string;
  bloques: Bloque[];
  sectores: Grupo[];
  /** Bloques y horas de la grilla semanal para una fecha cualquiera (no solo `fecha`). */
  planDeFecha?: (fecha: string) => PlanDeFecha;
  /** Refleja en la planilla semanal un riego movido de un día a otro desde acá. */
  onMoverEntreDias?: (codigo: string, deFecha: string, aFecha: string) => void;
  onCerrar: () => void;
}) {
  const pd = useProgramaDiario(campoId, fecha, bloques, planDeFecha, onMoverEntreDias);
  const { soloLectura } = useCampo();
  const cerrar = () => descartarCambios(pd.sucio) && onCerrar();
  const [autoAbierto, setAutoAbierto] = useState(false);
  const [descargarAbierto, setDescargarAbierto] = useState(false);
  const [logoSrc, setLogoSrc] = useState<string | null>(null);
  useEffect(() => {
    let vivo = true;
    void logoUrl().then((url) => {
      if (vivo) setLogoSrc(url);
    });
    return () => {
      vivo = false;
    };
  }, []);
  const esMovil = useEsMovil();
  const [arrastrando, setArrastrando] = useState<Arrastre | null>(null);
  const [sueltoFuera, setSueltoFuera] = useState<(Arrastre & { x: number; y: number }) | null>(null);

  const porCodigo = useMemo(() => new Map(bloques.map((b) => [b.codigo, b])), [bloques]);
  const sectorDe = (codigo: string) => porCodigo.get(codigo)?.sector ?? "";
  const sectoresUsados = sectores.map((g) => g.sector);

  const puestas = useMemo(() => horasPuestas(pd.turnos), [pd.turnos]);
  const asignadosHoy = useMemo(() => new Set(puestas.keys()), [puestas]);
  const plan = planDeFecha?.(fecha);
  const planificados = Object.values(plan?.bloquesPorSector ?? {}).flat();
  // Horas puestas que no calzan con la planificación de la semana.
  const distintos = planificados.length
    ? [...new Set([...planificados, ...puestas.keys()])]
        .map((codigo) => ({
          codigo,
          puestas: puestas.get(codigo) ?? 0,
          plan: plan?.horasPorBloque[codigo] ? turnosDeRiego(plan.horasPorBloque[codigo]) : 0,
        }))
        .filter((d) => d.puestas !== d.plan)
    : [];
  const horasSector = (s: string) => pd.turnos.filter((t) => t.bloques.some((c) => sectorDe(c) === s)).length;
  const conRiego = pd.turnos.filter((t) => t.bloques.length > 0);
  const diaDe = (t: TurnoEditor) => sumarDias(fecha, diaDeTurno(t.horaInicio, pd.inicio));
  const paraExportar = () => pd.turnos.map((t) => ({ dia: diaDe(t), horaInicio: t.horaInicio, bloques: t.bloques }));
  /** El programa parte antes de que termine el del día anterior. */
  const seTopa = pd.inicio !== null && conRiego.length > 0 && diaDe(conRiego[0]) === fecha && pd.partida !== INICIO_DIA && conRiego[0].horaInicio < pd.partida;

  const totalTurno = (t: TurnoEditor) =>
    t.bloques.reduce((a, c) => a + (porCodigo.get(c)?.caudalLs ?? 0), 0);

  return (
    <div
      style={esMovil ? { ...overlay, padding: 8 } : overlay}
      onClick={cerrar}
      onDragOver={(e) => {
        if (arrastrando) e.preventDefault();
      }}
      onDrop={(e) => {
        if (arrastrando) setSueltoFuera({ ...arrastrando, x: e.clientX, y: e.clientY });
        setArrastrando(null);
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          ...card,
          width: 1060,
          maxWidth: esMovil ? "calc(100vw - 16px)" : "95vw",
          height: esMovil ? "calc(100dvh - 16px)" : "min(92vh, 1010px)",
        }}
      >
        <header style={head}>
          <div>
            <div style={{ fontFamily: FONT_DISPLAY, fontSize: 15, fontWeight: 600, color: T.ink }}>
              Programación diaria
            </div>
            <div style={{ fontFamily: FONT_MONO, fontSize: 10.5, color: T.muted, marginTop: 1 }}>
              24 turnos de una hora · personal en planta {VENTANA_INICIO}–{VENTANA_FIN} · meta {CAUDAL_MIN_LS}–{CAUDAL_MAX_LS}{" "}
              L/s por turno
            </div>
          </div>
          <button onClick={cerrar} aria-label="Cerrar" style={{ border: "none", background: "none", cursor: "pointer", color: T.muted }}>
            <X size={18} />
          </button>
        </header>

        <div style={{ flexShrink: 0, display: "flex", alignItems: "center", gap: 8, padding: "10px 16px", borderBottom: `1px solid ${T.lineSoft}`, flexWrap: "wrap" }}>
          {!soloLectura && <div style={{ position: "relative" }}>
            <GhostButton onClick={() => setAutoAbierto((v) => !v)}>
              <Wand2 size={13} /> planificar automático
            </GhostButton>
            {autoAbierto && (
              <AutoPopoverDiario
                sectores={sectores}
                planificados={planificados}
                generando={pd.generando}
                onGenerar={(codigos) => {
                  void pd.generarAuto(codigos);
                  setAutoAbierto(false);
                }}
                onCerrar={() => setAutoAbierto(false)}
              />
            )}
          </div>}
          {pd.inicio !== null && !pd.cargando && (
            <label style={{ display: "flex", alignItems: "center", gap: 4, fontFamily: FONT_MONO, fontSize: 11, color: T.muted }}>
              parte a las
              <span style={{ width: 72 }}>
                {soloLectura ? pd.inicio : <HoraEditable etiqueta="hora en que parte el día" hora={pd.inicio} onCambiar={pd.cambiarInicio} />}
              </span>
            </label>
          )}
          {conRiego.length > 0 && (
            <span style={{ fontFamily: FONT_MONO, fontSize: 11, color: T.muted }}>
              riego {conRiego[0].horaInicio}–{horaFin(conRiego[conRiego.length - 1].horaInicio)} · {conRiego.length} h
            </span>
          )}
          <div style={{ flex: 1 }} />
          <div style={{ position: "relative" }}>
            <GhostButton onClick={() => setDescargarAbierto((v) => !v)}>
              <Download size={13} /> descargar <ChevronDown size={12} />
            </GhostButton>
            {descargarAbierto && (
              <>
                <div onClick={() => setDescargarAbierto(false)} style={{ position: "fixed", inset: 0, zIndex: 60 }} />
                <div
                  style={{
                    position: "absolute",
                    top: "calc(100% + 6px)",
                    right: 0,
                    zIndex: 61,
                    width: 160,
                    background: T.surface,
                    border: `1px solid ${T.line}`,
                    borderRadius: 5,
                    boxShadow: "0 12px 34px rgba(21,33,63,0.18)",
                    overflow: "hidden",
                  }}
                >
                  {[
                    {
                      label: "Excel (.xlsx)",
                      // Las librerías de Excel y PDF son pesadas: se bajan recién al exportar.
                      onClick: () =>
                        void import("@/lib/exportarProgramaDiario").then((m) =>
                          m.exportarProgramaDiarioXlsx(
                            fecha,
                            paraExportar(),
                            bloques,
                            campoNombre,
                            pd.nota,
                          ),
                        ).catch(avisarFalloDescarga),
                    },
                    {
                      label: "PDF",
                      onClick: () =>
                        void import("@/lib/exportarProgramaDiarioPdf").then((m) =>
                          m.exportarProgramaDiarioPdf(
                            fecha,
                            paraExportar(),
                            bloques,
                            campoNombre,
                            pd.nota,
                          ),
                        ).catch(avisarFalloDescarga),
                    },
                  ].map((op) => (
                    <button
                      key={op.label}
                      onClick={() => {
                        op.onClick();
                        setDescargarAbierto(false);
                      }}
                      style={{
                        display: "block",
                        width: "100%",
                        textAlign: "left",
                        fontFamily: FONT_MONO,
                        fontSize: 11.5,
                        color: T.ink,
                        background: "none",
                        border: "none",
                        padding: "8px 12px",
                        cursor: "pointer",
                      }}
                    >
                      {op.label}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
          {!soloLectura && <button
            onClick={() => void pd.guardar()}
            disabled={pd.guardando || pd.choco}
            style={{
              fontFamily: FONT_MONO,
              fontSize: 11,
              fontWeight: 600,
              color: "#fff",
              background: T.crop,
              border: "none",
              borderRadius: 3,
              padding: "7px 14px",
              cursor: pd.guardando || pd.choco ? "default" : "pointer",
              opacity: pd.choco ? 0.5 : 1,
            }}
          >
            {pd.guardando ? "guardando…" : pd.guardadoOk === false && !pd.choco ? "reintentar" : "guardar"}
          </button>}
        </div>

        {pd.choco && (
          <div role="alert" style={{ flexShrink: 0, margin: "10px 16px 0", padding: "8px 12px", display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap", background: T.soilSoft, color: T.soil, borderRadius: 4, fontFamily: FONT_SANS, fontSize: 12.5 }}>
            Otra persona cambió la programación mientras la editabas. Carga lo que guardó y repite tus cambios.
            <GhostButton onClick={pd.recargar}>cargar lo guardado</GhostButton>
          </div>
        )}
        {(pd.avisos.length > 0 || distintos.length > 0 || seTopa) && !pd.cargando && !pd.generando && (
          <div style={{ flexShrink: 0, margin: "10px 16px 0", padding: "8px 12px", background: "#FFF8E1", border: "1px solid #F0D98C", borderRadius: 4 }}>
            {pd.avisos.map((a, i) => (
              <div key={i} style={{ fontFamily: FONT_SANS, fontSize: 11.5, color: "#7A5C00", lineHeight: 1.5 }}>
                {a}
              </div>
            ))}
            {seTopa && <div style={{ fontFamily: FONT_SANS, fontSize: 11.5, color: "#7A5C00", lineHeight: 1.5 }}>El riego del día anterior termina a las {pd.partida}.</div>}
            {distintos.length > 0 && (
              <div style={{ fontFamily: FONT_SANS, fontSize: 11.5, color: "#7A5C00", lineHeight: 1.5 }}>
                Horas distintas a la planificación: {distintos.slice(0, 8).map((d) => `${d.codigo} ${d.puestas} de ${d.plan} h`).join(", ")}
                {distintos.length > 8 ? ` y ${distintos.length - 8} bloques más` : ""}.
              </div>
            )}
          </div>
        )}

        {/* Instructivo del día (editable) y fecha — el rojo/negrita y las
            franjas de color solo van en el Excel/PDF descargado, acá se ve
            liso como el resto de la app. */}
        <div style={{ flexShrink: 0, padding: "14px 16px 4px" }}>
          {logoSrc && <img src={logoSrc} alt="Córpora Agrícola" style={{ height: 26, display: "block", margin: "0 auto 8px" }} />}
          <textarea
            value={pd.nota}
            onChange={(e) => pd.setNota(e.target.value)}
            rows={2}
            placeholder="instructivo del día (editable) — va arriba de la tabla al descargar"
            style={{
              display: "block",
              width: "100%",
              boxSizing: "border-box",
              resize: "vertical",
              fontFamily: FONT_SANS,
              fontSize: 12,
              color: T.ink,
              textAlign: "center",
              background: "transparent",
              border: `1px dashed ${T.lineSoft}`,
              borderRadius: 4,
              padding: "6px 10px",
              lineHeight: 1.4,
            }}
          />
          <div style={{ fontFamily: FONT_DISPLAY, fontSize: 14, fontWeight: 600, color: T.ink, textAlign: "center", margin: "8px 0 2px" }}>
            {fechaCompleta(fecha)}
          </div>
        </div>

        {/* Encabezado fijo de verdad: una tabla aparte arriba, no `position:
            sticky` sobre el <thead> de la tabla que scrollea. El sticky acá
            (header + body en la misma tabla, dentro de un contenedor con
            `overflow:auto` que a su vez vive en una caja de alto por
            flexbox) tiene un bug de repintado en Chrome — al hacer scroll
            de verdad (rueda del mouse) la fila que va quedando atrás
            reaparece pintada ENCIMA del encabezado en vez de detrás. Con
            dos tablas separadas (mismo `colgroup` para que las columnas
            calcen) es imposible que se superpongan porque no comparten
            scroll ni sticky. */}
        {/* En teléfono las 7 columnas de sector no caben: encabezado y cuerpo
            van dentro de una misma franja que se desplaza hacia el lado (así
            las columnas siguen calzando). En escritorio esta envoltura no
            cambia nada. */}
        <div
          style={{
            flex: "1 1 auto",
            minHeight: 0,
            display: "flex",
            flexDirection: "column",
            overflowX: esMovil ? "auto" : undefined,
          }}
        >
        <div
          style={{
            flex: "1 1 auto",
            minHeight: 0,
            display: "flex",
            flexDirection: "column",
            minWidth: esMovil ? ANCHO_TABLA_MOVIL : undefined,
          }}
        >
        <div style={{ flexShrink: 0, padding: "8px 16px 0" }}>
          <table style={{ width: "100%", tableLayout: "fixed", borderCollapse: "separate", borderSpacing: 0 }}>
            <colgroup>
              <col style={{ width: 78 }} />
              {sectoresUsados.map((s) => (
                <col key={s} style={{ width: ANCHO_COLUMNA[s] }} />
              ))}
              <col style={{ width: 84 }} />
            </colgroup>
            <thead>
              <tr>
                <th style={th}>HRS</th>
                {sectoresUsados.map((s) => (
                  <th key={s} style={th}>
                    {s}
                    {horasSector(s) > 0 && <span style={{ color: T.faint, fontWeight: 400, textTransform: "none" }}> · {horasSector(s)} h</span>}
                  </th>
                ))}
                <th style={th}>LTS/SG</th>
              </tr>
            </thead>
          </table>
        </div>

        <div style={{ flex: "1 1 auto", minHeight: 0, overflow: "hidden", position: "relative" }}>
        <div style={{ position: "absolute", inset: 0, padding: "0 16px 16px", overflow: "auto" }}>
          {pd.errorCarga ? (
            <div role="alert" style={{ padding: 30, textAlign: "center", color: T.muted, fontFamily: FONT_SANS }}>
              {pd.errorCarga}{" "}
              <GhostButton onClick={pd.recargar}>Reintentar</GhostButton>
            </div>
          ) : pd.cargando ? (
            <div style={{ padding: 30, textAlign: "center", color: T.muted, fontFamily: FONT_SANS }}>Cargando…</div>
          ) : (
            <table style={{ width: "100%", tableLayout: "fixed", borderCollapse: "separate", borderSpacing: 0 }}>
              <colgroup>
                <col style={{ width: 78 }} />
                {sectoresUsados.map((s) => (
                  <col key={s} style={{ width: ANCHO_COLUMNA[s] }} />
                ))}
                <col style={{ width: 84 }} />
              </colgroup>
              <tbody>
                {pd.turnos.map((t, i) => {
                  const cambiaDia = diaDe(t) !== (i ? diaDe(pd.turnos[i - 1]) : fecha);
                  const total = totalTurno(t);
                  const fueraDePlanta = t.horaInicio < VENTANA_INICIO || t.horaInicio > VENTANA_FIN;
                  const dentro = total >= CAUDAL_MIN_LS && total <= CAUDAL_MAX_LS;
                  return (
                    <Fragment key={t.horaInicio}>
                    {cambiaDia && (
                      <tr>
                        <td colSpan={sectoresUsados.length + 2} style={{ ...td, fontFamily: FONT_MONO, fontSize: 10.5, fontWeight: 600, color: T.muted, background: T.bg }}>
                          {fechaCompleta(diaDe(t))}
                        </td>
                      </tr>
                    )}
                    <tr>
                      <td
                        style={{
                          ...td,
                          fontFamily: FONT_MONO,
                          fontSize: 11.5,
                          color: fueraDePlanta ? T.faint : T.ink,
                          fontWeight: fueraDePlanta ? 400 : 600,
                        }}
                        title={fueraDePlanta ? "fuera del turno de personal en planta — riego automático, sin presencia" : undefined}
                      >
                        {soloLectura ? (
                          t.horaInicio
                        ) : (
                          <HoraEditable etiqueta="hora del turno" hora={t.horaInicio} onCambiar={(h) => pd.cambiarHora(t.orden, h)} />
                        )}
                      </td>
                      {sectoresUsados.map((s) => {
                        const codigo = t.bloques.find((c) => sectorDe(c) === s) ?? null;
                        const puedeSoltar = arrastrando && arrastrando.sector === s && arrastrando.orden !== t.orden;
                        return (
                          <td
                            key={s}
                            style={{
                              ...td,
                              background: puedeSoltar ? T.cropSoft : undefined,
                            }}
                            onDragOver={(e) => {
                              if (arrastrando?.sector === s) e.preventDefault();
                            }}
                            onDrop={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              if (arrastrando?.sector === s) {
                                pd.moverBloque(arrastrando.codigo, arrastrando.orden, t.orden);
                              }
                              setArrastrando(null);
                            }}
                          >
                            {codigo ? (
                              <span
                                draggable={!soloLectura}
                                onDragStart={() => setArrastrando({ codigo, sector: s, orden: t.orden })}
                                onDragEnd={() => setArrastrando(null)}
                                onClick={
                                  esMovil && !soloLectura
                                    ? (e) => setSueltoFuera({ codigo, sector: s, orden: t.orden, x: e.clientX, y: e.clientY })
                                    : undefined
                                }
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 5,
                                  fontFamily: FONT_MONO,
                                  fontSize: 11,
                                  color: T.ink,
                                  background: T.bg,
                                  border: `1px solid ${T.line}`,
                                  borderRadius: 3,
                                  padding: esMovil ? "8px 8px" : "3px 6px",
                                  cursor: "grab",
                                }}
                                title={`${porCodigo.get(codigo)?.caudalLs.toFixed(1) ?? 0} L/s — arrastrar para mover, o soltar fuera para quitar o mandar a otro día`}
                              >
                                {codigo}
                                <span style={{ color: T.faint }}>{porCodigo.get(codigo)?.caudalLs.toFixed(1)}</span>
                              </span>
                            ) : (
                              <SelectorBloque
                                bloques={bloques.filter((b) => b.sector === s)}
                                asignadosHoy={asignadosHoy}
                                onElegir={(codigo) => pd.asignarBloque(t.orden, codigo)}
                              />
                            )}
                          </td>
                        );
                      })}
                      <td
                        style={{
                          ...td,
                          fontFamily: FONT_MONO,
                          fontSize: 11.5,
                          fontWeight: 600,
                          color: total === 0 ? T.faint : dentro ? T.crop : T.alert,
                        }}
                      >
                        {total > 0 ? total.toFixed(1) : "·"}
                      </td>
                    </tr>
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
        </div>
        </div>
        </div>

        <footer style={{ ...foot, justifyContent: "flex-end" }}>
          <GhostButton onClick={cerrar}>cerrar</GhostButton>
        </footer>
      </div>

      {sueltoFuera && (
        <SoltarFueraMenu
          arrastre={sueltoFuera}
          fecha={fecha}
          horas={tramoDe(pd.turnos, sueltoFuera.codigo, sueltoFuera.orden).n}
          onQuitar={(soloEsaHora) => {
            pd.quitarBloque(sueltoFuera.orden, sueltoFuera.codigo, soloEsaHora);
            setSueltoFuera(null);
          }}
          onMover={(fechaDestino) => {
            void pd.moverAOtroDia(sueltoFuera.codigo, sueltoFuera.orden, fechaDestino);
            setSueltoFuera(null);
          }}
          onCerrar={() => setSueltoFuera(null)}
        />
      )}
    </div>
  );
}

/**
 * Hora de un turno, editable en el lugar: se escribe y se aplica al salir del
 * campo o con Enter (así la fila no salta de lugar mientras se teclea);
 * Escape la deja como estaba. Si no se puede aplicar (hora repetida), vuelve
 * a la anterior — el motivo sale en los avisos.
 */
function HoraEditable({ etiqueta, hora, onCambiar }: { etiqueta: string; hora: string; onCambiar: (hora: string) => boolean }) {
  const [borrador, setBorrador] = useState(hora);
  useEffect(() => setBorrador(hora), [hora]);
  const aplicar = () => {
    if (borrador && borrador !== hora) {
      if (!onCambiar(borrador)) setBorrador(hora);
    } else {
      setBorrador(hora);
    }
  };
  return (
    <input
      type="time"
      value={borrador}
      aria-label={etiqueta}
      onChange={(e) => setBorrador(e.target.value)}
      onBlur={(e) => {
        e.currentTarget.style.borderColor = "transparent";
        aplicar();
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          setBorrador(hora);
          e.currentTarget.blur();
        }
      }}
      style={{
        width: "100%",
        boxSizing: "border-box",
        fontFamily: FONT_MONO,
        fontSize: 11.5,
        fontWeight: "inherit",
        color: "inherit",
        background: "transparent",
        border: "1px solid transparent",
        borderRadius: 3,
        padding: "2px 0",
      }}
      onFocus={(e) => (e.currentTarget.style.borderColor = T.line)}
      onMouseEnter={(e) => (e.currentTarget.style.borderColor = T.line)}
      onMouseLeave={(e) => {
        if (document.activeElement !== e.currentTarget) e.currentTarget.style.borderColor = "transparent";
      }}
    />
  );
}

/** Menú que aparece al soltar un bloque fuera de una celda válida: quitarlo del día o mandarlo a otro. */
function SoltarFueraMenu({
  arrastre,
  fecha,
  horas,
  onQuitar,
  onMover,
  onCerrar,
}: {
  arrastre: { codigo: string; sector: string; x: number; y: number };
  fecha: string;
  /** Horas seguidas del riego que se tomó. */
  horas: number;
  onQuitar: (soloEsaHora: boolean) => void;
  onMover: (fechaDestino: string) => void;
  onCerrar: () => void;
}) {
  const [fechaDestino, setFechaDestino] = useState(sumarDias(fecha, 1));
  const left = Math.min(arrastre.x, window.innerWidth - 230);
  const top = Math.min(arrastre.y, window.innerHeight - 160);

  return (
    <div onClick={(e) => e.stopPropagation()} style={{ position: "fixed", inset: 0, zIndex: 80 }}>
      <div onClick={onCerrar} style={{ position: "fixed", inset: 0 }} />
      <div
        style={{
          position: "fixed",
          left,
          top,
          width: 220,
          background: T.surface,
          border: `1px solid ${T.line}`,
          borderRadius: 5,
          boxShadow: "0 12px 34px rgba(21,33,63,0.22)",
          padding: 10,
        }}
      >
        <div style={{ fontFamily: FONT_MONO, fontSize: 11, fontWeight: 600, color: T.ink, marginBottom: 8 }}>
          {arrastre.codigo} · sector {arrastre.sector} · {horas} h
        </div>
        {[
          { texto: "quitar de este día", soloEsaHora: false },
          ...(horas > 1 ? [{ texto: "quitar solo esta hora", soloEsaHora: true }] : []),
        ].map((op) => (
          <button
            key={op.texto}
            onClick={() => onQuitar(op.soloEsaHora)}
            style={{
              width: "100%",
              textAlign: "left",
              fontFamily: FONT_SANS,
              fontSize: 11.5,
              color: T.alert,
              background: "none",
              border: `1px solid ${T.lineSoft}`,
              borderRadius: 3,
              padding: "6px 8px",
              cursor: "pointer",
              marginBottom: 8,
            }}
          >
            {op.texto}
          </button>
        ))}
        <div style={{ fontFamily: FONT_MONO, fontSize: 9.5, letterSpacing: 0.4, color: T.muted, marginBottom: 4 }}>
          O MANDAR A OTRO DÍA
        </div>
        <div style={{ display: "flex", gap: 5 }}>
          <input
            type="date"
            value={fechaDestino}
            onChange={(e) => setFechaDestino(e.target.value)}
            style={{
              flex: 1,
              fontFamily: FONT_MONO,
              fontSize: 11,
              color: T.ink,
              border: `1px solid ${T.line}`,
              borderRadius: 3,
              padding: "5px 6px",
            }}
          />
          <button
            onClick={() => onMover(fechaDestino)}
            disabled={!fechaDestino || fechaDestino === fecha}
            style={{
              fontFamily: FONT_MONO,
              fontSize: 11,
              fontWeight: 600,
              color: "#fff",
              background: T.crop,
              border: "none",
              borderRadius: 3,
              padding: "5px 10px",
              cursor: fechaDestino && fechaDestino !== fecha ? "pointer" : "default",
              opacity: fechaDestino && fechaDestino !== fecha ? 1 : 0.5,
            }}
          >
            mover
          </button>
        </div>
      </div>
    </div>
  );
}

/** Combo simple para asignar un bloque libre de este sector a la celda. */
function SelectorBloque({
  bloques,
  asignadosHoy,
  onElegir,
}: {
  bloques: Bloque[];
  asignadosHoy: Set<string>;
  onElegir: (codigo: string) => void;
}) {
  return (
    <select
      value=""
      onChange={(e) => {
        if (e.target.value) onElegir(e.target.value);
      }}
      style={{
        fontFamily: FONT_MONO,
        fontSize: 10.5,
        color: T.faint,
        background: "transparent",
        border: `1px dashed ${T.line}`,
        borderRadius: 3,
        padding: "4px 3px",
        width: "100%",
        cursor: "pointer",
      }}
    >
      <option value="">+ agregar</option>
      {bloques.map((b) => (
        <option key={b.id} value={b.codigo}>
          {b.codigo} · {b.caudalLs.toFixed(1)} L/s{asignadosHoy.has(b.codigo) ? " (ya programado)" : ""}
        </option>
      ))}
    </select>
  );
}

function AutoPopoverDiario({
  sectores,
  planificados,
  generando,
  onGenerar,
  onCerrar,
}: {
  sectores: Grupo[];
  /** Códigos con riego ese día en la planificación: parten elegidos. */
  planificados: string[];
  generando: boolean;
  onGenerar: (codigos: string[]) => void;
  onCerrar: () => void;
}) {
  const todos = sectores.flatMap((g) => g.bloques.map((b) => b.codigo));
  const [seleccion, setSeleccion] = useState<Set<string>>(() => new Set(planificados.length ? planificados : todos));
  const activo = (codigo: string) => seleccion.has(codigo);

  const toggle = (codigo: string) => {
    const s = new Set(seleccion);
    if (s.has(codigo)) s.delete(codigo);
    else s.add(codigo);
    setSeleccion(s);
  };

  const generar = () => onGenerar(todos.filter(activo));

  return (
    <>
      <div onClick={onCerrar} style={{ position: "fixed", inset: 0, zIndex: 60 }} />
      <div
        style={{
          position: "absolute",
          top: "calc(100% + 6px)",
          left: 0,
          zIndex: 61,
          width: 320,
          background: T.surface,
          border: `1px solid ${T.line}`,
          borderRadius: 5,
          boxShadow: "0 12px 34px rgba(21,33,63,0.18)",
          padding: 12,
        }}
      >
        <div style={{ fontFamily: FONT_MONO, fontSize: 10, letterSpacing: 0.5, color: T.muted, marginBottom: 6 }}>
          BLOQUES A PROGRAMAR HOY
        </div>
        <div style={{ maxHeight: 220, overflowY: "auto", border: `1px solid ${T.lineSoft}`, borderRadius: 3, padding: "4px 6px", marginBottom: 10 }}>
          {sectores.map((g) => (
            <div key={g.sector} style={{ marginBottom: 3 }}>
              <div style={{ fontFamily: FONT_MONO, fontSize: 9.5, fontWeight: 600, letterSpacing: 0.5, color: T.muted, padding: "2px 0" }}>
                SECTOR {g.sector}
              </div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                {g.bloques.map((b) => (
                  <button
                    key={b.id}
                    onClick={() => toggle(b.codigo)}
                    style={{
                      fontFamily: FONT_MONO,
                      fontSize: 10,
                      color: activo(b.codigo) ? T.ink : T.faint,
                      background: activo(b.codigo) ? T.cropSoft : T.bg,
                      border: `1px solid ${activo(b.codigo) ? T.crop : T.line}`,
                      borderRadius: 2,
                      padding: "2px 5px",
                      cursor: "pointer",
                    }}
                  >
                    {b.codigo}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>

        <p style={{ fontFamily: FONT_SANS, fontSize: 10.5, color: T.faint, margin: "0 0 10px" }}>
          Reemplaza lo que hubiera asignado.
        </p>

        <button
          onClick={generar}
          disabled={generando || seleccion.size === 0}
          style={{
            width: "100%",
            fontFamily: FONT_MONO,
            fontSize: 11.5,
            fontWeight: 600,
            color: "#fff",
            background: T.crop,
            border: "none",
            borderRadius: 3,
            padding: "8px 0",
            cursor: generando || seleccion.size === 0 ? "default" : "pointer",
            opacity: seleccion.size === 0 ? 0.5 : 1,
          }}
        >
          {generando ? "generando…" : "generar"}
        </button>
      </div>
    </>
  );
}

/** Hora en que termina un turno de una hora. */
const horaFin = (hora: string) => `${String((Number(hora.slice(0, 2)) + 1) % 24).padStart(2, "0")}${hora.slice(2)}`;

/** Ancho mínimo de la tabla de turnos en teléfono (hora + 7 sectores + Clonal + caudal). */
const ANCHO_TABLA_MOVIL = 1220;

const overlay: React.CSSProperties = {
  position: "fixed",
  inset: 0,
  background: "rgba(21,33,63,0.35)",
  display: "grid",
  placeItems: "center",
  zIndex: 40,
  padding: 20,
};
const card: React.CSSProperties = {
  background: T.surface,
  border: `1px solid ${T.line}`,
  borderRadius: 6,
  boxShadow: "0 20px 50px rgba(21,33,63,0.25)",
  overflow: "hidden",
  display: "flex",
  flexDirection: "column",
};
const head: React.CSSProperties = {
  flexShrink: 0,
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  padding: "12px 16px",
  borderBottom: `1px solid ${T.lineSoft}`,
};
const foot: React.CSSProperties = {
  flexShrink: 0,
  display: "flex",
  alignItems: "center",
  padding: "10px 16px",
  borderTop: `1px solid ${T.lineSoft}`,
};
/** El Clonal lleva códigos largos («Proyecto(B1)»): sin ancho propio, la ficha tapa el caudal del turno. */
const ANCHO_COLUMNA: Record<string, number | undefined> = { Clonal: 144 };
const th: React.CSSProperties = {
  fontFamily: FONT_MONO,
  fontSize: 9.5,
  fontWeight: 600,
  letterSpacing: 0.4,
  textTransform: "uppercase",
  color: T.muted,
  textAlign: "left",
  padding: "6px 6px",
  borderBottom: `1px solid ${T.line}`,
  background: T.surface,
};
const td: React.CSSProperties = {
  padding: "5px 6px",
  borderBottom: `1px solid ${T.lineSoft}`,
  verticalAlign: "middle",
};
