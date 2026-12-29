/**
 * La planilla en sí: barra de navegación/acciones + la grilla multi-semana
 * (scroll horizontal, cabecera y columna de bloque `sticky`) + el panel lateral
 * del bloque (`PanelBloque`: riego largo, patrón de horas y notas) + los menús
 * y diálogos de edición rápida. El color de las celdas y las medidas de la
 * grilla salen de `estiloGrilla`. Extract puramente visual desde `Planificacion`
 * — toda la lógica vive en los hooks de `./hooks`; este componente solo
 * calcula lo que hace falta para *dibujar* (reposición, alertas, filtro) y
 * arma el JSX. Ver PLANIFICACION_DISEÑO.md §7.
 */
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Calendar, ChevronLeft, ChevronRight, Droplet, LineChart, Undo2, Users, Wand2 } from "lucide-react";
import { FONT_DISPLAY, FONT_MONO, FONT_SANS, T, toneReposicion, VELO } from "@/design/tokens";
import { CodigoBloque, GhostButton } from "@/design/primitives";
import { Shell } from "@/layout/Shell";
import { api, zonaDe } from "@/api";
import type { AyudaContextual, Bloque, ModoAuto, OrigenCelda, RiegosSemana } from "@/api";
import { useAsync } from "@/lib/useAsync";
import { useCampo } from "@/context/CampoProvider";
import { useEsMovil } from "@/lib/usePantalla";
import { calcularSemana, etoEfectivo, type ResumenSemana } from "@/lib/reposicion";
import { COLOR_CELDA } from "@/lib/coloresCelda";
import {
  esFinde,
  etiquetaDiaCorta,
  fechaLarga,
  isoHoy,
  moverSemana,
  NOM_MES,
  semanaDe,
  type Semana,
} from "@/lib/semana";
import { EtoHistoricoModal } from "./EtoHistoricoModal";
import { CapacidadTurnosModal } from "./CapacidadTurnosModal";
import { ProgramaDiarioPopover } from "./ProgramaDiarioPopover";
import { diaConMes, PanelBloque } from "./PanelBloque";
import {
  MEDIDAS,
  MEDIDAS_MOVIL,
  META_REPOSICION,
  tonoCelda,
  type MedidasGrilla,
  type TonoCelda,
} from "./estiloGrilla";
import { diasDeRiego } from "@/lib/planAuto";
import { nulos, SECTORES, type Grupo, type ResultadoSemana } from "./planUtils";
import type { PlanDeFecha } from "./hooks/useProgramaDiario";
import type { UsePlanesSemanaResult } from "./hooks/usePlanesSemana";
import type { UseAutoPlanResult } from "./hooks/useAutoPlan";
import type { UseEtoHistoricoResult } from "./hooks/useEtoHistorico";
import type { UseRiegoLargoResult } from "./hooks/useRiegoLargo";
import type { UseEdicionContextualResult } from "./hooks/useEdicionContextual";

const COLS_SEM = 8; // 7 días + reposición

// Anchos fijos de columna (px), según la pantalla — ver `MEDIDAS` en
// `estiloGrilla.ts`. `table-layout: fixed` + estos anchos evitan que, con
// varias semanas visibles, `table-layout: auto` comprima las columnas por
// debajo de lo que necesita el contenido (ej. "2.65" recortado a "2,") — el
// ancho declarado en las cabeceras dejaba de respetarse al crecer el número
// de columnas. La de reposición no es solo texto: barra + % + días regados +
// lluvia opcional; con `table-layout: fixed` el contenido más largo no tiene
// dónde desbordar sin pisar la columna siguiente.

/** Fondo de la columna de hoy, de arriba abajo. */
const FONDO_HOY = "#EEF6F0";
/** Velo que resalta la fila y la columna bajo el cursor (o con el foco). */
const VELO_CRUCE = "linear-gradient(rgba(34,57,122,0.07),rgba(34,57,122,0.07))";
const ALTO_GRILLA = "calc(100vh - 210px)";
/** En teléfono la grilla llena la pantalla bajo la barra superior al desplazar hasta ella. */
const ALTO_GRILLA_MOVIL = "calc(100dvh - 68px)";
/** Separador entre semanas: un tono más oscuro que las líneas de celda. */
const LINEA_SEMANA = "#B4BFD1";

/** Celda de cabecera fija a la izquierda (esquina + rótulos ET0/Lluvia). */
const headL = (z: number): React.CSSProperties => ({
  position: "sticky",
  left: 0,
  zIndex: z,
  background: T.surface,
  boxShadow: `inset -1px 0 0 ${T.line}`,
});

/** Fondo de una celda de día: anotación > hoy > fin de semana > blanco. */
function fondoDia(fecha: string, hoy: string, anotacion?: string | null): string {
  if (anotacion) return anotacion;
  if (fecha === hoy) return FONDO_HOY;
  return esFinde(fecha) ? T.bg : T.surface;
}

export function GrillaSemanas({
  campoId,
  campoNombre,
  base,
  setBase,
  nSemanas,
  setNSemanas,
  semanas,
  bloques,
  plan,
  auto,
  eto,
  largo,
  popovers,
}: {
  campoId: string;
  campoNombre: string;
  base: Semana;
  setBase: (s: Semana) => void;
  nSemanas: number;
  setNSemanas: (n: number) => void;
  semanas: Semana[];
  bloques: Bloque[];
  plan: UsePlanesSemanaResult;
  auto: UseAutoPlanResult;
  eto: UseEtoHistoricoResult;
  largo: UseRiegoLargoResult;
  popovers: UseEdicionContextualResult;
}) {
  const { planes, cargando, errorCarga, recargar, setHora, setClima, setHorasDisponibles, setAnotacion } = plan;
  const [capacidadAbierto, setCapacidadAbierto] = useState(false);
  const esMovil = useEsMovil();
  const m = esMovil ? MEDIDAS_MOVIL : MEDIDAS;
  const hoy = isoHoy();
  const {
    autoAbierto, setAutoAbierto, modoAuto, setModoAuto, frecuenciaDias, setFrecuenciaDias, riegosSemana, setRiegosSemana,
    rango, setRango, bloquesSel, setBloquesSel, generar, generando, error: errorAuto, conflicto, setConflicto,
    aplicarAuto, vaciarRango,
  } = auto;
  const { etoAbierto, setEtoAbierto, eto: etoValor, setEtoOverride } = eto;
  const { soloLectura } = useCampo();
  const { largoPorBloque, guardarRiegoLargo } = largo;
  const {
    anotEditar, setAnotEditar, filaEditar, setFilaEditar, menuSemana, setMenuSemana,
  } = popovers;

  const sectores = useMemo<Grupo[]>(
    () =>
      SECTORES.map((s) => ({ sector: s, bloques: bloques.filter((b) => b.sector === s) })).filter(
        (g) => g.bloques.length,
      ),
    [bloques],
  );

  // reposición por semana — usa el ET0 real cuando hay dato medido ese día,
  // si no cae al teórico (ver `etoEfectivo`).
  const calcs = useMemo(() => {
    const out: Record<string, ResumenSemana> = {};
    for (const s of semanas) {
      const p = planes[s.lunes];
      if (p) out[s.lunes] = calcularSemana(bloques, etoEfectivo(p.et0, p.et0Real), p.lluvia, p.horas);
    }
    return out;
  }, [semanas, planes, bloques]);
  const filasPorSemana = useMemo(() => {
    const out: Record<string, Map<string, ResumenSemana["filas"][number]>> = {};
    for (const [lunes, c] of Object.entries(calcs)) {
      out[lunes] = new Map(c.filas.map((f) => [f.bloqueId, f]));
    }
    return out;
  }, [calcs]);

  // m³/h y horas por día de cada semana (para balancear la carga de riego)
  const ppById = useMemo(() => new Map(bloques.map((b) => [b.id, b.ppSistemaMmh ?? 0])), [bloques]);
  const haById = useMemo(() => new Map(bloques.map((b) => [b.id, b.superficieHa ?? 0])), [bloques]);
  const totalesPorSemana = useMemo(() => {
    const out: Record<string, { horas: number[]; m3h: number[] }> = {};
    for (const s of semanas) {
      const p = planes[s.lunes];
      if (!p) continue;
      const horas = new Array(7).fill(0);
      const m3h = new Array(7).fill(0);
      for (const b of bloques) {
        const fila = p.horas[b.id] ?? nulos();
        for (let d = 0; d < 7; d++) {
          const h = fila[d] ?? 0;
          if (h > 0) {
            horas[d] += h;
            m3h[d] += (ppById.get(b.id) ?? 0) * (haById.get(b.id) ?? 0) * 10;
          }
        }
      }
      out[s.lunes] = {
        horas: horas.map((x) => Math.round(x * 10) / 10),
        m3h: m3h.map((x) => Math.round(x)),
      };
    }
    return out;
  }, [semanas, planes, bloques, ppById, haById]);

  // alerta por bloque: rojo si queda corto todas las semanas visibles, azul si
  // se pasa en todas. Necesita al menos 2 semanas con agua para no marcar ruido.
  const alertaBloque = useMemo(() => {
    const out = new Map<string, "bajo" | "sobre" | null>();
    for (const b of bloques) {
      // Sin mm por riego (bloque sin horas normales) el % no significa nada: no se alerta.
      if (b.mmPorRiego <= 0) {
        out.set(b.id, null);
        continue;
      }
      const reps = semanas
        .map((s) => filasPorSemana[s.lunes]?.get(b.id))
        .filter((f): f is NonNullable<typeof f> => !!f && f.mmRecuperados > 0)
        .map((f) => f.reposicionPct);
      let a: "bajo" | "sobre" | null = null;
      if (reps.length >= 2 && reps.every((r) => r < 85)) a = "bajo";
      else if (reps.length >= 2 && reps.every((r) => r > 125)) a = "sobre";
      out.set(b.id, a);
    }
    return out;
  }, [bloques, semanas, filasPorSemana]);

  // filtro de la grilla
  const [filtro, setFiltro] = useState<string>(""); // "" | "600".. | "largo" | "bajo" | "sobre"
  const [programaDiarioFecha, setProgramaDiarioFecha] = useState<string | null>(null);
  // Primero se guarda lo pendiente de la planilla: el servidor calcula con ella a qué hora queda libre el riego.
  const abrirProgramaDiario = (fecha: string) =>
    void Promise.allSettled(semanas.map((s) => plan.guardarAhora(s.lunes))).then(() => setProgramaDiarioFecha(fecha));
  // Bloques ya con horas>0 en la grilla semanal para una fecha cualquiera
  // (no solo la abierta), agrupados por sector — para arrancar "Programación
  // diaria" ya relleno cuando el día no tiene un programa propio guardado, y
  // también para sembrar el día destino al mover un riego hacia otro día que
  // tampoco tenga nada guardado todavía (ver `ProgramaDiarioPopover` /
  // `useProgramaDiario`). Si la fecha cae en una semana no cargada, no hay
  // nada que devolver — se sigue igual, solo que ese día arranca vacío.
  const planDeFecha = useCallback(
    (fecha: string): PlanDeFecha => {
      const s = semanas.find((s) => s.dias.includes(fecha));
      const p = s ? planes[s.lunes] : undefined;
      const out: PlanDeFecha = { bloquesPorSector: {}, horasPorBloque: {} };
      if (!s || !p) return out;
      const idx = s.dias.indexOf(fecha);
      for (const b of bloques) {
        const h = p.horas[b.id]?.[idx];
        if (h == null || h <= 0) continue;
        (out.bloquesPorSector[b.sector] ??= []).push(b.codigo);
        out.horasPorBloque[b.codigo] = h;
      }
      return out;
    },
    [semanas, planes, bloques],
  );

  /**
   * Al mover un riego de un día a otro desde "Programación diaria", refleja
   * el cambio en la planilla semanal: saca la hora del día de origen y la
   * pone en el día destino (mismo bloque, mismo valor) — así ambas vistas
   * quedan consistentes. Si el bloque no tenía hora en el día de origen (p.
   * ej. se había agregado a mano solo en el diario) no hay nada que mover.
   * Si alguna de las dos fechas cae fuera de las semanas cargadas, esa punta
   * no se puede actualizar acá — el traspaso en programación diaria igual
   * funciona, solo que esa semana no se ve reflejada hasta recargarla.
   */
  const moverBloqueEntreDiasSemanal = useCallback(
    (codigo: string, deFecha: string, aFecha: string) => {
      const bloque = bloques.find((b) => b.codigo === codigo);
      const sOrigen = semanas.find((s) => s.dias.includes(deFecha));
      if (!bloque || !sOrigen) return;
      const idxOrigen = sOrigen.dias.indexOf(deFecha);
      const valor = planes[sOrigen.lunes]?.horas[bloque.id]?.[idxOrigen] ?? null;
      if (valor == null) return;
      setHora(sOrigen.lunes, bloque.id, idxOrigen, null);
      const sDestino = semanas.find((s) => s.dias.includes(aFecha));
      if (sDestino) setHora(sDestino.lunes, bloque.id, sDestino.dias.indexOf(aFecha), valor);
    },
    [bloques, semanas, planes, setHora],
  );
  const sectoresVista = useMemo(() => {
    if (!filtro) return sectores;
    if (SECTORES.includes(filtro)) return sectores.filter((g) => g.sector === filtro);
    return sectores
      .map((g) => ({
        sector: g.sector,
        bloques: g.bloques.filter((b) => {
          if (filtro === "largo")
            return semanas.some((s) => planes[s.lunes]?.riegoLargoDia[b.id] != null);
          if (filtro === "bajo") return alertaBloque.get(b.id) === "bajo";
          if (filtro === "sobre") return alertaBloque.get(b.id) === "sobre";
          return true;
        }),
      }))
      .filter((g) => g.bloques.length);
  }, [filtro, sectores, semanas, planes, alertaBloque]);

  // Fila de teclado (data-r) continua entre TODOS los sectores visibles, no
  // por sector — si no, al llegar al último bloque de un sector, ↓ no
  // encontraba la fila siguiente (el índice saltaba de sector a sector) y el
  // navegador terminaba restándole al valor con la flecha, en vez de bajar
  // al bloque de abajo. Ver `onKeyGrid`.
  const filaIndexPorBloque = useMemo(() => {
    const m = new Map<string, number>();
    let i = 0;
    for (const g of sectoresVista) for (const b of g.bloques) m.set(b.id, i++);
    return m;
  }, [sectoresVista]);

  const gridRef = useRef<HTMLDivElement>(null);
  // Input de fecha nativo (invisible) para saltar directo a un mes/año — su
  // propio selector del navegador ya resuelve la navegación año a año, sin
  // reinventar un calendario a mano.
  const fechaSaltoRef = useRef<HTMLInputElement>(null);
  const onKeyGrid = (e: React.KeyboardEvent) => {
    const el = e.target as HTMLInputElement;
    const r = Number(el.dataset.r);
    const c = Number(el.dataset.c);
    if (Number.isNaN(r) || Number.isNaN(c)) return;
    /** Va a (rr,cc) si hay una celda ahí; devuelve si encontró. */
    const ir = (rr: number, cc: number): boolean => {
      const next = gridRef.current?.querySelector<HTMLInputElement>(`input[data-r="${rr}"][data-c="${cc}"]`);
      if (!next) return false;
      e.preventDefault();
      next.focus();
      next.select();
      return true;
    };
    if (e.key === "ArrowDown" || e.key === "Enter") {
      // Si no hay fila de abajo, igual hay que frenar la flecha nativa — si
      // no, en un <input type="number"> ArrowDown/Up le RESTA/SUMA el paso
      // al valor en vez de no hacer nada.
      if (!ir(r + 1, c)) e.preventDefault();
    } else if (e.key === "ArrowUp") {
      if (!ir(r - 1, c)) e.preventDefault();
    } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      // Como en Excel: siempre a la celda vecina (no hace falta que el
      // cursor esté en una punta del texto), y al llegar al último/primer
      // día de la semana, sigue en el primer/último día de la semana
      // siguiente/anterior en vez de quedarse pegado ahí.
      const di = c % COLS_SEM;
      const wi = Math.floor(c / COLS_SEM);
      const destino =
        e.key === "ArrowRight"
          ? di === 6
            ? (wi + 1) * COLS_SEM // primer día de la semana siguiente
            : c + 1
          : di === 0
            ? wi * COLS_SEM - 2 // último día de la semana anterior: (wi-1)*COLS_SEM + 6
            : c - 1;
      ir(r, destino);
    }
  };

  // Resalte de la columna bajo el cursor (o con el foco). Va por una regla CSS
  // que se reescribe a mano, no por estado: así mover el mouse no vuelve a
  // dibujar los cientos de celdas de la planilla. La fila se resalta sola con
  // `:hover`/`:focus-within` (ver `index.css`).
  const estiloColumnaRef = useRef<HTMLStyleElement>(null);
  const columnaResaltada = useRef<string | null>(null);
  const resaltarColumna = (destino: EventTarget | null) => {
    const col = (destino as HTMLElement | null)?.closest?.<HTMLElement>("td[data-col]")?.dataset.col ?? null;
    if (col === columnaResaltada.current) return;
    columnaResaltada.current = col;
    if (estiloColumnaRef.current) {
      estiloColumnaRef.current.textContent =
        col == null ? "" : `.grilla-plan td[data-col="${col}"]{background-image:${VELO_CRUCE} !important}`;
    }
  };

  // Panel lateral del bloque: `filaEditar` es el bloque abierto y `anotEditar`
  // la celda cuya nota se edita dentro del panel (doble clic en la celda).
  const bloquePanel = filaEditar ? bloques.find((b) => b.id === filaEditar) ?? null : null;
  const cerrarPanel = useCallback(() => {
    setFilaEditar(null);
    setAnotEditar(null);
  }, [setFilaEditar, setAnotEditar]);
  const editarNotaPanel = useCallback(
    (c: { lunes: string; dia: number } | null) =>
      setAnotEditar(c && filaEditar ? { lunes: c.lunes, bloqueId: filaEditar, dia: c.dia } : null),
    [setAnotEditar, filaEditar],
  );

  // En teléfono caben pocos días: al abrir (o al cambiar de semana) la planilla
  // se desplaza sola para dejar el día de hoy al centro.
  useEffect(() => {
    const g = gridRef.current;
    if (!esMovil || cargando || !g) return;
    const wi = semanas.findIndex((s) => s.dias.includes(hoy));
    if (wi < 0) return;
    const x = wi * (7 * m.colDia + m.colRep) + semanas[wi].dias.indexOf(hoy) * m.colDia;
    g.scrollLeft = Math.max(0, x - (g.clientWidth - m.colBloque - m.colDia) / 2);
    // solo al cargar o al moverse de semana; no cada vez que se edita una celda
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [esMovil, cargando, base.lunes]);

  const mesActual = Number(base.dias[3].slice(5, 7));
  const codigos = useMemo(() => new Map(bloques.map((b) => [b.id, b.codigo])), [bloques]);
  const colTotal = 1 + semanas.length * COLS_SEM;
  // Ancho exacto de la tabla = suma de sus columnas. Se lo damos explícito
  // (junto con table-layout: fixed) para que el navegador no lo recalcule
  // solo — con auto/minWidth nomás, al crecer el número de semanas terminaba
  // comprimiendo columnas por debajo de su ancho declarado.
  const anchoTabla = m.colBloque + semanas.length * (7 * m.colDia + m.colRep);

  return (
    <Shell titulo="Planificación" ancho="completo" entrada={false}>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {/* --- barra --- */}
        <div style={barra}>
          <NavBtn onClick={() => setBase(moverSemana(base, -1))}>
            <ChevronLeft size={15} />
          </NavBtn>
          <div style={{ minWidth: 150 }}>
            <div style={{ fontFamily: FONT_DISPLAY, fontSize: 14, fontWeight: 600, color: T.ink }}>
              Semana {base.numero}
              {nSemanas > 1 && `–${semanas[nSemanas - 1].numero}`}
            </div>
            <div style={{ fontFamily: FONT_SANS, fontSize: 11.5, color: T.muted, marginTop: 1 }}>
              {fechaLarga(semanas[0].dias[0])} — {fechaLarga(semanas[nSemanas - 1].dias[6])}
            </div>
          </div>
          <NavBtn onClick={() => setBase(moverSemana(base, 1))}>
            <ChevronRight size={15} />
          </NavBtn>
          <GhostButton onClick={() => setBase(semanaDe(isoHoy()))}>hoy</GhostButton>
          <span style={{ position: "relative" }}>
            <NavBtn onClick={() => fechaSaltoRef.current?.showPicker?.() ?? fechaSaltoRef.current?.click()}>
              <Calendar size={14} />
            </NavBtn>
            <input
              ref={fechaSaltoRef}
              type="date"
              value={base.dias[0]}
              onChange={(e) => e.target.value && setBase(semanaDe(e.target.value))}
              title="ir a una fecha"
              style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0, border: "none", cursor: "pointer" }}
            />
          </span>

          <div style={{ width: 1, height: 22, background: T.lineSoft, margin: "0 2px" }} />
          <div style={{ display: "flex", alignItems: "center", gap: 6, whiteSpace: "nowrap" }}>
            <span style={{ fontFamily: FONT_SANS, fontSize: 11.5, color: T.muted }}>Semanas</span>
            {[1, 2, 3, 4].map((n) => (
              <button
                key={n}
                onClick={() => setNSemanas(n)}
                aria-pressed={nSemanas === n}
                style={{
                  fontFamily: FONT_MONO,
                  fontSize: 12,
                  width: 26,
                  height: 26,
                  color: nSemanas === n ? "#fff" : T.inkSoft,
                  background: nSemanas === n ? T.crop : T.bg,
                  border: `1px solid ${nSemanas === n ? T.crop : T.line}`,
                  borderRadius: 3,
                  cursor: "pointer",
                }}
              >
                {n}
              </button>
            ))}
          </div>


          <div style={{ flex: 1 }} />

          <select
            value={filtro}
            onChange={(e) => setFiltro(e.target.value)}
            aria-label="Filtrar bloques"
            style={{
              fontFamily: FONT_SANS,
              fontSize: 12,
              color: filtro ? T.crop : T.inkSoft,
              background: filtro ? T.cropSoft : T.bg,
              border: `1px solid ${filtro ? T.crop : T.line}`,
              borderRadius: 3,
              padding: "4px 6px",
            }}
          >
            <option value="">Todos los bloques</option>
            {sectores.map((g) => (
              <option key={g.sector} value={g.sector}>
                Sector {g.sector}
              </option>
            ))}
            <option value="largo">Con riego largo</option>
            <option value="bajo">Bajo meta</option>
            <option value="sobre">Sobre meta</option>
          </select>

          {!soloLectura && (
            <BtnAccion onClick={() => plan.deshacerUltimo?.()} disabled={!plan.deshacerUltimo}>
              <Undo2 size={13} /> Deshacer
            </BtnAccion>
          )}
          {!soloLectura && <div style={{ position: "relative" }}>
            <BtnAccion onClick={() => setAutoAbierto((v) => !v)} activo={autoAbierto}>
              <Wand2 size={13} /> Planificar automático
            </BtnAccion>
            {autoAbierto && (
              <AutoPopover
                modo={modoAuto}
                setModo={setModoAuto}
                frecuenciaDias={frecuenciaDias}
                setFrecuenciaDias={setFrecuenciaDias}
                riegosSemana={riegosSemana}
                setRiegosSemana={setRiegosSemana}
                rango={rango}
                setRango={setRango}
                sectores={sectores}
                bloquesSel={bloquesSel}
                setBloquesSel={setBloquesSel}
                onGenerar={generar}
                onVaciarRango={vaciarRango}
                generando={generando}
                error={errorAuto}
                movil={esMovil}
                onCerrar={() => setAutoAbierto(false)}
              />
            )}
          </div>}
          <BtnAccion onClick={() => setEtoAbierto(true)}>
            <LineChart size={13} /> ETo histórico
          </BtnAccion>
          <BtnAccion onClick={() => setCapacidadAbierto(true)}>
            <Users size={13} /> Capacidad de turnos
          </BtnAccion>
        </div>

        {errorCarga ? (
          <div role="alert" style={{ padding: 40, color: T.muted, fontFamily: FONT_SANS, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
            {errorCarga}
            <BtnAccion onClick={recargar}>Reintentar</BtnAccion>
          </div>
        ) : cargando ? (
          <div style={{ padding: 40, color: T.muted, fontFamily: FONT_SANS }}>Cargando…</div>
        ) : (
          <div style={{ display: "flex", gap: 14, alignItems: "flex-start" }}>
            <div
              ref={gridRef}
              className="grilla-plan"
              onKeyDown={onKeyGrid}
              onMouseOver={(e) => resaltarColumna(e.target)}
              onMouseLeave={() => resaltarColumna(document.activeElement)}
              onFocus={(e) => resaltarColumna(e.target)}
              onBlur={() => resaltarColumna(null)}
              style={esMovil ? { ...grilla, maxHeight: ALTO_GRILLA_MOVIL } : grilla}
            >
              <style ref={estiloColumnaRef} />
              <table
                style={{
                  borderCollapse: "separate",
                  borderSpacing: 0,
                  tableLayout: "fixed",
                  width: anchoTabla,
                  minWidth: "100%",
                }}
              >
                <colgroup>
                  <col style={{ width: m.colBloque }} />
                  {semanas.map((s) => (
                    <Fragment key={s.lunes}>
                      {s.dias.map((d) => (
                        <col key={d} style={{ width: m.colDia }} />
                      ))}
                      <col style={{ width: m.colRep }} />
                    </Fragment>
                  ))}
                </colgroup>
                <thead style={{ position: "sticky", top: 0, zIndex: 15 }}>
                  {/* rótulo de cada semana */}
                  <tr>
                    <th style={{ ...thBase, ...headL(20), textAlign: "left", paddingLeft: 12 }} rowSpan={2}>
                      Bloque
                    </th>
                    {semanas.map((s, wi) => {
                      const c = calcs[s.lunes];
                      return (
                        <th
                          key={s.lunes}
                          colSpan={COLS_SEM}
                          style={{
                            ...thBase,
                            textAlign: "left",
                            padding: "6px 8px 6px 12px",
                            background: T.bg,
                            boxShadow: `${wi > 0 ? `inset 2px 0 0 ${LINEA_SEMANA}, ` : ""}inset 0 -1px 0 ${T.lineSoft}`,
                          }}
                        >
                          <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
                            <span style={{ fontFamily: FONT_DISPLAY, fontSize: 12.5, fontWeight: 600, color: T.ink }}>
                              Semana {s.numero} · {s.etiqueta}
                            </span>
                            {c && (
                              <span style={{ fontFamily: FONT_SANS, fontSize: 11.5, color: T.muted }}>
                                <span style={{ fontWeight: 600, color: toneReposicion(c.reposicionPromedio).color }}>
                                  {c.reposicionPromedio}%
                                </span>{" "}
                                reposición · {c.horasTotales.toLocaleString("es-CL")} h
                                {c.lluviaTotal > 0 ? ` · ${c.lluviaTotal.toLocaleString("es-CL")} mm lluvia` : ""}
                                {planes[s.lunes]?.guardado ? " · guardado" : ""}
                              </span>
                            )}
                            <div style={{ flex: 1 }} />
                            <button
                              onClick={(e) => {
                                const r = e.currentTarget.getBoundingClientRect();
                                setMenuSemana((prev) =>
                                  prev?.lunes === s.lunes ? null : { lunes: s.lunes, x: r.right, y: r.bottom },
                                );
                              }}
                              style={{
                                fontFamily: FONT_MONO,
                                fontSize: 15,
                                lineHeight: 1,
                                color: T.muted,
                                background: "none",
                                border: "none",
                                cursor: "pointer",
                                padding: "2px 6px",
                              }}
                              title="Acciones de la semana"
                              aria-label={`Acciones de la semana ${s.numero}`}
                            >
                              ⋯
                            </button>
                          </div>
                        </th>
                      );
                    })}
                  </tr>
                  {/* días */}
                  <tr>
                    {semanas.map((s, wi) =>
                      s.dias
                        .map((d, di) => {
                          const { dia, num } = etiquetaDiaCorta(d);
                          const esHoy = d === hoy;
                          const pasado = d < hoy;
                          const nombre = dia.charAt(0).toUpperCase() + dia.slice(1);
                          return (
                            <th
                              key={d}
                              onClick={() => abrirProgramaDiario(d)}
                              title="Programación diaria de este día"
                              style={{
                                ...thBase,
                                padding: "4px 3px",
                                cursor: "pointer",
                                background: esHoy ? FONDO_HOY : esFinde(d) ? T.bg : T.surface,
                                color: pasado ? T.faint : T.muted,
                                boxShadow: `${wi > 0 && di === 0 ? `inset 2px 0 0 ${LINEA_SEMANA}, ` : ""}inset 0 -1px 0 ${T.lineSoft}`,
                              }}
                            >
                              <div
                                style={
                                  esHoy
                                    ? { background: T.crop, color: "#fff", borderRadius: 6, padding: "2px 0", margin: "0 2px" }
                                    : undefined
                                }
                              >
                                {nombre}
                                <br />
                                <span
                                  style={{
                                    fontSize: 13,
                                    fontWeight: 600,
                                    color: esHoy ? "#fff" : pasado ? T.faint : T.ink,
                                  }}
                                >
                                  {num}
                                </span>
                              </div>
                            </th>
                          );
                        })
                        .concat(
                          <th
                            key={`${s.lunes}-rep`}
                            style={{
                              ...thBase,
                              textAlign: "left",
                              paddingLeft: 12,
                              verticalAlign: "bottom",
                              boxShadow: `inset 1px 0 0 ${T.lineSoft}, inset 0 -1px 0 ${T.lineSoft}`,
                            }}
                          >
                            Reposición
                          </th>,
                        ),
                    )}
                  </tr>
                  {/* ET0 teórico */}
                  <tr>
                    <td style={{ ...tdClima, ...headL(18), ...rotuloClima }} title="Calculado a partir del ETo histórico">
                      ET0 teórico
                    </td>
                    {semanas.map((s, wi) => {
                      const p = planes[s.lunes];
                      return [
                        ...p.et0.map((v, i) => (
                          <td
                            key={`${s.lunes}-et0-${i}`}
                            data-col={wi * COLS_SEM + i}
                            style={{
                              ...tdClima,
                              backgroundColor: fondoDia(s.dias[i], hoy),
                              borderLeft: bordeIzq(wi, i),
                            }}
                          >
                            <NumCell etiqueta={`ET0 teórico, ${diaConMes(s.dias[i])}`} value={v} onChange={(n) => setClima(s.lunes, "et0", i, n)} r={-3} c={wi * COLS_SEM + i} step={0.1} placeholder="·" />
                          </td>
                        )),
                        <td key={`${s.lunes}-et0-r`} style={{ ...tdClima, ...notaClima }}>
                          {calcs[s.lunes] ? `demanda ${calcs[s.lunes].demanda.toLocaleString("es-CL")} mm` : ""}
                        </td>,
                      ];
                    })}
                  </tr>
                  {/* ET0 real — medido de verdad (WiseConn/DropControl); "–" sin dato aún */}
                  <tr>
                    <td
                      style={{ ...tdClima, ...headL(18), ...rotuloClima }}
                      title="Medido (estación / WiseConn-DropControl). Sin dato = usa el teórico"
                    >
                      ET0 real
                    </td>
                    {semanas.map((s, wi) => {
                      const p = planes[s.lunes];
                      return [
                        ...p.et0Real.map((v, i) => (
                          <td
                            key={`${s.lunes}-et0r-${i}`}
                            data-col={wi * COLS_SEM + i}
                            style={{
                              ...tdClima,
                              backgroundColor: fondoDia(s.dias[i], hoy),
                              borderLeft: bordeIzq(wi, i),
                            }}
                          >
                            <NumCell etiqueta={`ET0 real, ${diaConMes(s.dias[i])}`} value={v} onChange={(n) => setClima(s.lunes, "et0Real", i, n)} r={-2} c={wi * COLS_SEM + i} step={0.1} placeholder="–" />
                          </td>
                        )),
                        <td key={`${s.lunes}-et0r-r`} style={{ ...tdClima, ...notaClima }} />,
                      ];
                    })}
                  </tr>
                  {/* Lluvia */}
                  <tr>
                    <td style={{ ...tdClima, ...headL(18), ...rotuloClima, borderBottom: `1px solid ${T.line}` }}>Lluvia</td>
                    {semanas.map((s, wi) => {
                      const p = planes[s.lunes];
                      return [
                        ...p.lluvia.map((v, i) => (
                          <td
                            key={`${s.lunes}-ll-${i}`}
                            data-col={wi * COLS_SEM + i}
                            style={{
                              ...tdClima,
                              backgroundColor: fondoDia(s.dias[i], hoy),
                              borderLeft: bordeIzq(wi, i),
                              borderBottom: `1px solid ${T.line}`,
                            }}
                          >
                            <NumCell etiqueta={`Lluvia, ${diaConMes(s.dias[i])}`} value={v} onChange={(n) => setClima(s.lunes, "lluvia", i, n)} r={-1} c={wi * COLS_SEM + i} step={1} placeholder="0" />
                          </td>
                        )),
                        <td key={`${s.lunes}-ll-r`} style={{ ...tdClima, ...notaClima, borderBottom: `1px solid ${T.line}` }} />,
                      ];
                    })}
                  </tr>
                </thead>
                <tbody>
                  {sectoresVista.map((g) => (
                    <SectorFila key={g.sector} sector={g.sector} colSpan={colTotal}>
                      {g.bloques.map((b, ri) => {
                        const alerta = alertaBloque.get(b.id) ?? null;
                        const seleccionado = b.id === filaEditar;
                        return (
                          <tr key={b.id} className={`fila-bloque${seleccionado ? " fila-sel" : ""}`}>
                            <td
                              style={{
                                ...tdBloque,
                                ...stickyL,
                                height: m.altoFila,
                                boxShadow: seleccionado
                                  ? `inset 3px 0 0 ${T.navy}, inset -1px 0 0 ${T.line}`
                                  : stickyL.boxShadow,
                              }}
                            >
                              <button
                                disabled={soloLectura}
                                onClick={() => {
                                  setAnotEditar(null);
                                  setFilaEditar(seleccionado ? null : b.id);
                                }}
                                aria-expanded={seleccionado}
                                title={soloLectura ? undefined : "Abrir el panel de este bloque"}
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 6,
                                  width: "100%",
                                  height: "100%",
                                  padding: "0 10px 0 12px",
                                  background: "none",
                                  border: "none",
                                  cursor: soloLectura ? "default" : "pointer",
                                  textAlign: "left",
                                }}
                              >
                                {alerta && (
                                  <span
                                    title={
                                      alerta === "bajo"
                                        ? "Reposición bajo meta en las semanas visibles"
                                        : "Reposición sobre meta en las semanas visibles"
                                    }
                                    style={{
                                      width: 8,
                                      height: 8,
                                      borderRadius: 999,
                                      flexShrink: 0,
                                      background: alerta === "bajo" ? T.alert : T.water,
                                    }}
                                  />
                                )}
                                <CodigoBloque codigo={b.codigo} size={m.fuenteCelda} />
                              </button>
                            </td>
                            {semanas.map((s, wi) => {
                              const p = planes[s.lunes];
                              const horas = p.horas[b.id] ?? nulos();
                              const origen = p.origen[b.id] ?? nulos<OrigenCelda | null>();
                              const largoDia = p.riegoLargoDia[b.id] ?? null;
                              const fila = filasPorSemana[s.lunes]?.get(b.id);
                              const rowIdx = filaIndexPorBloque.get(b.id) ?? ri;
                              return [
                                ...horas.map((h, di) => {
                                  const anot = p.anotaciones[`${b.id}|${di}`];
                                  const col = anot?.color ? COLOR_CELDA[anot.color] : null;
                                  const fecha = s.dias[di];
                                  const tono = tonoCelda({
                                    horas: h,
                                    pasado: fecha < hoy,
                                    manual: origen[di] !== "auto",
                                    largo: largoDia === di,
                                  });
                                  return (
                                    <td
                                      key={`${s.lunes}-${di}`}
                                      data-col={wi * COLS_SEM + di}
                                      onDoubleClick={() => {
                                        if (soloLectura) return;
                                        setFilaEditar(b.id);
                                        setAnotEditar({ lunes: s.lunes, bloqueId: b.id, dia: di });
                                      }}
                                      style={{
                                        ...tdCell,
                                        position: "relative",
                                        height: m.altoFila,
                                        padding: m.margenCelda,
                                        borderLeft: bordeIzq(wi, di),
                                        backgroundColor: fondoDia(fecha, hoy, col?.bg),
                                        boxShadow: col ? `inset 0 0 0 2px ${col.borde}` : undefined,
                                      }}
                                    >
                                      <NumCell
                                        etiqueta={`${b.codigo}, ${diaConMes(fecha)}`}
                                        value={h}
                                        onChange={(n) => setHora(s.lunes, b.id, di, n)}
                                        r={rowIdx}
                                        c={wi * COLS_SEM + di}
                                        step={0.5}
                                        emphasize={(h ?? 0) >= 4}
                                        tono={tono}
                                        medidas={m}
                                      />
                                      {anot?.nota && (
                                        <span
                                          title={anot.nota}
                                          style={{
                                            position: "absolute",
                                            top: 0,
                                            right: 0,
                                            width: 0,
                                            height: 0,
                                            borderTop: `9px solid ${col?.punto ?? T.ink}`,
                                            borderLeft: "9px solid transparent",
                                          }}
                                        />
                                      )}
                                    </td>
                                  );
                                }),
                                <td
                                  key={`${s.lunes}-rep`}
                                  style={{
                                    borderBottom: `1px solid ${T.line}`,
                                    borderLeft: `1px solid ${T.line}`,
                                    padding: "0 8px 0 12px",
                                    whiteSpace: "nowrap",
                                  }}
                                >
                                  {fila && fila.mmPorRiego > 0 && fila.mmRecuperados > 0 ? (
                                    <CeldaReposicion
                                      pct={fila.reposicionPct}
                                      dias={fila.diasRegados}
                                      lluvia={fila.mmLluvia}
                                      medidas={m}
                                    />
                                  ) : (
                                    <span style={{ fontFamily: FONT_MONO, fontSize: 12, color: T.faint }}>—</span>
                                  )}
                                </td>,
                              ];
                            })}
                          </tr>
                        );
                      })}
                    </SectorFila>
                  ))}
                  {/* totales por día — carga de riego por semana */}
                  <tr>
                    <td
                      style={{
                        ...tdBloque,
                        ...stickyL,
                        zIndex: 6,
                        background: T.bgDeep,
                        padding: "0 10px 0 12px",
                        fontFamily: FONT_SANS,
                        fontSize: 11.5,
                        fontWeight: 600,
                        color: T.inkSoft,
                        borderTop: `1px solid ${T.line}`,
                      }}
                    >
                      Horas del día
                    </td>
                    {semanas.map((s, wi) => {
                      const tot = totalesPorSemana[s.lunes] ?? { horas: new Array(7).fill(0), m3h: new Array(7).fill(0) };
                      return [
                        ...tot.horas.map((h, di) => (
                          <td
                            key={`${s.lunes}-tot-${di}`}
                            data-col={wi * COLS_SEM + di}
                            title={`${h} h · ${tot.m3h[di].toLocaleString("es-CL")} m³/h`}
                            style={{
                              ...tdCell,
                              textAlign: "center",
                              padding: "6px 2px",
                              backgroundColor: T.bgDeep,
                              borderTop: `1px solid ${T.line}`,
                              borderLeft: bordeIzq(wi, di),
                              fontFamily: FONT_MONO,
                              fontSize: 11.5,
                              fontWeight: s.dias[di] === hoy ? 600 : 400,
                              color: h > 0 ? (s.dias[di] === hoy ? T.crop : T.inkSoft) : T.faint,
                            }}
                          >
                            {h > 0 ? h.toLocaleString("es-CL") : ""}
                          </td>
                        )),
                        <td
                          key={`${s.lunes}-tot-r`}
                          style={{
                            ...tdCell,
                            backgroundColor: T.bgDeep,
                            borderTop: `1px solid ${T.line}`,
                            borderLeft: `1px solid ${T.lineSoft}`,
                            padding: "6px 12px",
                            fontFamily: FONT_SANS,
                            fontSize: 11.5,
                            color: T.inkSoft,
                            whiteSpace: "nowrap",
                          }}
                        >
                          Total {(calcs[s.lunes]?.horasTotales ?? 0).toLocaleString("es-CL")} h
                        </td>,
                      ];
                    })}
                  </tr>
                </tbody>
              </table>
            </div>

            {bloquePanel && (
              <PanelBloque
                bloque={bloquePanel}
                ficha={largoPorBloque.get(bloquePanel.id) ?? null}
                semanas={semanas}
                planes={planes}
                celda={
                  anotEditar && anotEditar.bloqueId === bloquePanel.id
                    ? { lunes: anotEditar.lunes, dia: anotEditar.dia }
                    : null
                }
                onEditarCelda={editarNotaPanel}
                onGuardarAnotacion={(lunes, dia, a) => setAnotacion(lunes, bloquePanel.id, dia, a)}
                onAplicar={(patron) => plan.aplicarFila(bloquePanel.id, patron)}
                onGuardarRiegoLargo={(patch) => void guardarRiegoLargo(bloquePanel.id, patch)}
                onCerrar={cerrarPanel}
                altoMaximo={ALTO_GRILLA}
                movil={esMovil}
              />
            )}
          </div>
        )}

        <AyudaContextualPie campoId={campoId} mes={mesActual} />
      </div>

      {conflicto && (
        <ConflictoDialog
          resultados={conflicto}
          codigos={codigos}
          onReemplazar={() => aplicarAuto(conflicto, "reemplazar")}
          onConservar={() => aplicarAuto(conflicto, "conservar")}
          onCancelar={() => setConflicto(null)}
        />
      )}

      {etoAbierto && etoValor && (
        <EtoHistoricoModal
          campoId={campoId}
          inicial={etoValor}
          onCerrar={() => setEtoAbierto(false)}
          onGuardado={(e) => setEtoOverride(e)}
        />
      )}

      {capacidadAbierto && (
        <CapacidadTurnosModal
          semanas={semanas}
          sectores={sectores}
          planes={planes}
          setHorasDisponibles={setHorasDisponibles}
          onCerrar={() => setCapacidadAbierto(false)}
        />
      )}

      {menuSemana && (
        <MenuSemana
          x={menuSemana.x}
          y={menuSemana.y}
          onCopiar={() => {
            const s = semanaDe(menuSemana.lunes);
            setMenuSemana(null);
            if (window.confirm(`¿Copiar la semana ${moverSemana(s, -1).numero} en la ${s.numero}? Se reemplazan las horas de la semana ${s.numero}.`))
              void plan.copiarSemanaAnterior(s.lunes);
          }}
          onVaciar={() => {
            const s = semanaDe(menuSemana.lunes);
            setMenuSemana(null);
            if (window.confirm(`¿Vaciar la semana ${s.numero}? Se borran sus horas, el riego largo y las notas.`)) plan.vaciarSemana(s.lunes);
          }}
          onRepetir={(n) => {
            const s = semanaDe(menuSemana.lunes);
            setMenuSemana(null);
            const [a, b] = [moverSemana(s, 1).numero, moverSemana(s, n).numero];
            const donde = n === 1 ? `la semana siguiente (${a})` : `las ${n} semanas siguientes (${a} a ${b})`;
            if (window.confirm(`¿Repetir la semana ${s.numero} en ${donde}? Se reemplaza todo lo que tengan: horas, riego largo y notas.`))
              void plan.repetirAdelante(s.lunes, n);
          }}
          onExportar={() => {
            plan.exportarCsv(menuSemana.lunes);
            setMenuSemana(null);
          }}
          maxRepetir={4}
          onCerrar={() => setMenuSemana(null)}
        />
      )}

      {programaDiarioFecha && (
        <ProgramaDiarioPopover
          campoId={campoId}
          campoNombre={campoNombre}
          fecha={programaDiarioFecha}
          bloques={bloques}
          sectores={sectores}
          planDeFecha={planDeFecha}
          onMoverEntreDias={moverBloqueEntreDiasSemanal}
          onCerrar={() => setProgramaDiarioFecha(null)}
        />
      )}
    </Shell>
  );
}

/* --------------------------------------------------------- menú de la semana */

function MenuSemana({
  x,
  y,
  onCopiar,
  onVaciar,
  onRepetir,
  onExportar,
  maxRepetir,
  onCerrar,
}: {
  x: number;
  y: number;
  onCopiar: () => void;
  onVaciar: () => void;
  onRepetir: (n: number) => void;
  onExportar: () => void;
  maxRepetir: number;
  onCerrar: () => void;
}) {
  const item: React.CSSProperties = {
    display: "block",
    width: "100%",
    textAlign: "left",
    fontFamily: FONT_SANS,
    fontSize: 12,
    color: T.inkSoft,
    background: "none",
    border: "none",
    cursor: "pointer",
    padding: "7px 12px",
    textTransform: "none",
    letterSpacing: 0,
    fontWeight: 400,
  };
  return (
    <>
      <div onClick={onCerrar} style={{ position: "fixed", inset: 0, zIndex: 44 }} />
      <div
        style={{
          position: "fixed",
          top: y + 4,
          left: Math.max(8, x - 220),
          zIndex: 45,
          width: 220,
          background: T.surface,
          border: `1px solid ${T.line}`,
          borderRadius: 5,
          boxShadow: "0 12px 30px rgba(21,33,63,0.18)",
          padding: "4px 0",
        }}
      >
        <button style={item} onClick={onCopiar}>
          copiar de la semana anterior
        </button>
        <button style={item} onClick={onExportar}>
          exportar a CSV
        </button>
        <div style={{ padding: "6px 12px 2px", fontFamily: FONT_MONO, fontSize: 11, color: T.muted }}>
          REPETIR EN LAS SIGUIENTES
        </div>
        <div style={{ display: "flex", gap: 4, padding: "0 12px 6px" }}>
          {Array.from({ length: maxRepetir }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
              onClick={() => onRepetir(n)}
              style={{
                flex: 1,
                fontFamily: FONT_MONO,
                fontSize: 11,
                color: T.inkSoft,
                background: T.bg,
                border: `1px solid ${T.line}`,
                borderRadius: 3,
                padding: "5px 0",
                cursor: "pointer",
              }}
            >
              {n}
            </button>
          ))}
        </div>
        <div style={{ borderTop: `1px solid ${T.lineSoft}`, marginTop: 2 }} />
        <button style={{ ...item, color: T.alert }} onClick={onVaciar}>
          vaciar la semana
        </button>
      </div>
    </>
  );
}

/* ------------------------------------------------------------------- piezas */

function NavBtn({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} style={navBtn}>
      {children}
    </button>
  );
}

function BtnAccion({
  onClick,
  children,
  activo,
  disabled,
}: {
  onClick: () => void;
  children: React.ReactNode;
  activo?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        fontFamily: FONT_SANS,
        fontSize: 12,
        fontWeight: 500,
        color: activo ? T.crop : T.inkSoft,
        background: activo ? T.cropSoft : T.surface,
        border: `1px solid ${activo ? T.crop : T.line}`,
        borderRadius: 3,
        padding: "5px 10px",
        cursor: disabled ? "default" : "pointer",
        opacity: disabled ? 0.45 : 1,
      }}
    >
      {children}
    </button>
  );
}

function SectorFila({
  sector,
  colSpan,
  children,
}: {
  sector: string;
  colSpan: number;
  children: React.ReactNode;
}) {
  return (
    <>
      <tr>
        <td
          colSpan={colSpan}
          style={{
            position: "sticky",
            left: 0,
            zIndex: 8,
            background: T.bgDeep,
            borderTop: `1px solid ${T.line}`,
            borderBottom: `1px solid ${T.lineSoft}`,
            padding: "6px 12px",
          }}
        >
          {/* pegado a la izquierda: el nombre del sector no se pierde al desplazar las semanas */}
          <span
            style={{
              position: "sticky",
              left: 12,
              display: "inline-block",
              fontFamily: FONT_SANS,
              fontSize: 12,
              fontWeight: 600,
              color: T.inkSoft,
            }}
          >
            Sector {sector}
          </span>
        </td>
      </tr>
      {children}
    </>
  );
}

/** Reposición de un bloque en la semana: barra con la zona meta, % y días regados. */
function CeldaReposicion({
  pct,
  dias,
  lluvia,
  medidas,
}: {
  pct: number;
  dias: number;
  lluvia: number;
  medidas: MedidasGrilla;
}) {
  const { color } = toneReposicion(pct);
  const { desde, hasta, tope } = META_REPOSICION;
  const marca: React.CSSProperties = { position: "absolute", top: 0, bottom: 0, width: 1, background: "rgba(21,33,63,0.4)" };
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
      <div
        title={`Meta: ${desde}% a ${hasta}%`}
        style={{
          position: "relative",
          width: medidas.barraRep,
          height: 8,
          borderRadius: 4,
          background: T.bgDeep,
          overflow: "hidden",
          flexShrink: 0,
        }}
      >
        <div
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: `${(desde / tope) * 100}%`,
            width: `${((hasta - desde) / tope) * 100}%`,
            background: "rgba(46,122,71,0.24)",
          }}
        />
        <div
          style={{
            position: "absolute",
            top: 0,
            bottom: 0,
            left: 0,
            width: `${(Math.max(0, Math.min(tope, pct)) / tope) * 100}%`,
            background: color,
            borderRadius: 4,
          }}
        />
        <div style={{ ...marca, left: `${(desde / tope) * 100}%` }} />
        <div style={{ ...marca, left: `${(hasta / tope) * 100}%` }} />
      </div>
      <span
        style={{
          fontFamily: FONT_MONO,
          fontSize: medidas.fuenteCelda,
          fontWeight: 600,
          color,
          fontVariantNumeric: "tabular-nums",
          width: 40,
          textAlign: "right",
          flexShrink: 0,
        }}
      >
        {Math.round(pct)}%
      </span>
      <span style={{ fontFamily: FONT_SANS, fontSize: 11.5, color: T.muted }}>
        {dias > 0 ? `${dias} ${dias === 1 ? "día" : "días"}` : ""}
        {lluvia > 0 && (
          <span title="Lluvia de la semana" style={{ color: T.water, marginLeft: 6, whiteSpace: "nowrap" }}>
            <Droplet size={11} style={{ verticalAlign: -1, marginRight: 2 }} />
            {lluvia.toLocaleString("es-CL")} mm
          </span>
        )}
      </span>
    </div>
  );
}

function AutoPopover({
  modo,
  setModo,
  frecuenciaDias,
  setFrecuenciaDias,
  riegosSemana,
  setRiegosSemana,
  rango,
  setRango,
  sectores,
  bloquesSel,
  setBloquesSel,
  onGenerar,
  onVaciarRango,
  generando,
  error,
  movil,
  onCerrar,
}: {
  movil: boolean;
  modo: ModoAuto;
  setModo: (m: ModoAuto) => void;
  frecuenciaDias: number;
  setFrecuenciaDias: (n: number) => void;
  riegosSemana: RiegosSemana;
  setRiegosSemana: (r: RiegosSemana) => void;
  rango: { desde: string; hasta: string };
  setRango: (r: { desde: string; hasta: string }) => void;
  sectores: Grupo[];
  bloquesSel: Set<string>;
  setBloquesSel: (s: Set<string>) => void;
  onGenerar: () => void;
  onVaciarRango: () => void;
  generando: boolean;
  error: string | null;
  onCerrar: () => void;
}) {
  const total = sectores.reduce((a, g) => a + g.bloques.length, 0);
  const nSel = bloquesSel.size === 0 ? total : bloquesSel.size;
  const esFrec = modo === "frecuencia";
  const conRango = modo !== "historico";
  const todosIds = () => sectores.flatMap((g) => g.bloques.map((b) => b.id));
  const [confirmarVaciar, setConfirmarVaciar] = useState(false);

  const toggle = (id: string) => {
    const s = new Set(bloquesSel.size === 0 ? todosIds() : bloquesSel);
    if (s.has(id)) s.delete(id);
    else s.add(id);
    setBloquesSel(s.size === total ? new Set() : s);
  };
  const toggleSector = (g: Grupo) => {
    const s = new Set(bloquesSel.size === 0 ? todosIds() : bloquesSel);
    const todosOn = g.bloques.every((b) => s.has(b.id));
    for (const b of g.bloques) (todosOn ? s.delete(b.id) : s.add(b.id));
    setBloquesSel(s.size === total ? new Set() : s);
  };
  const activo = (id: string) => bloquesSel.size === 0 || bloquesSel.has(id);

  return (
    <>
      <div onClick={onCerrar} style={{ position: "fixed", inset: 0, zIndex: 40, background: movil ? VELO : undefined }} />
      <div
        className={movil ? "hoja-movil" : undefined}
        style={{
          // en teléfono no cuelga del botón (se saldría de la pantalla): hoja centrada
          ...(movil
            ? { position: "fixed", top: 64, left: 12, right: 12, maxHeight: "calc(100dvh - 80px)", overflowY: "auto" }
            : { position: "absolute", top: "calc(100% + 6px)", right: 0, width: 340 }),
          zIndex: 41,
          background: T.surface,
          border: `1px solid ${T.line}`,
          borderRadius: 5,
          boxShadow: "0 12px 34px rgba(21,33,63,0.18)",
          padding: 12,
        }}
      >
        <div style={rotulo}>MODO</div>
        <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
          <OpcionModo activo={modo === "historico"} onClick={() => setModo("historico")}>
            histórico ETo
          </OpcionModo>
          <OpcionModo activo={esFrec} onClick={() => setModo("frecuencia")}>
            frecuencia fija
          </OpcionModo>
          <OpcionModo activo={modo === "semanal"} onClick={() => setModo("semanal")}>
            días por semana
          </OpcionModo>
        </div>

        {esFrec && (
          <>
            <div style={rotulo}>CADA</div>
            <Numeros etiqueta="días entre riegos" valores={[1, 2, 3, 4]} valor={frecuenciaDias} sufijo="d" onElegir={setFrecuenciaDias} />
          </>
        )}
        {conRango ? (
          <>
            <div style={rotulo}>DESDE — HASTA</div>
            <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
              <input
                type="date"
                value={rango.desde}
                onChange={(e) => setRango({ ...rango, desde: e.target.value })}
                style={inputFecha}
              />
              <input
                type="date"
                value={rango.hasta}
                onChange={(e) => setRango({ ...rango, hasta: e.target.value })}
                style={inputFecha}
              />
            </div>

            <div style={{ ...rotulo, display: "flex", justifyContent: "space-between" }}>
              <span>{modo === "semanal" ? "BLOQUES" : `BLOQUES · ${nSel} de ${total}`}</span>
              <span style={{ display: "flex", gap: 10 }}>
                {modo !== "semanal" && (
                  <button
                    onClick={() => setBloquesSel(new Set())}
                    style={{ fontFamily: FONT_MONO, fontSize: 11, color: T.water, background: "none", border: "none", cursor: "pointer" }}
                  >
                    todos
                  </button>
                )}
                <button
                  onClick={() => setConfirmarVaciar(true)}
                  title="borra lo planificado (no lo ya registrado) en el rango y bloques de arriba"
                  style={{ fontFamily: FONT_MONO, fontSize: 11, color: T.alert, background: "none", border: "none", cursor: "pointer" }}
                >
                  eliminar planificado
                </button>
              </span>
            </div>
            {confirmarVaciar && (
              <div
                style={{
                  background: T.alertSoft,
                  border: `1px solid ${T.alert}`,
                  borderRadius: 3,
                  padding: 8,
                  marginBottom: 10,
                  fontFamily: FONT_SANS,
                  fontSize: 11,
                  color: T.ink,
                }}
              >
                ¿Eliminar todo lo planificado del {fechaLarga(rango.desde)} al {fechaLarga(rango.hasta)} para
                {bloquesSel.size ? ` ${bloquesSel.size} bloque${bloquesSel.size === 1 ? "" : "s"}` : " todos los bloques"}?
                Los riegos ya registrados no se tocan.
                <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                  <button
                    onClick={() => setConfirmarVaciar(false)}
                    style={{ fontFamily: FONT_MONO, fontSize: 11, color: T.faint, background: "none", border: "none", cursor: "pointer" }}
                  >
                    cancelar
                  </button>
                  <button
                    onClick={() => {
                      onVaciarRango();
                      setConfirmarVaciar(false);
                    }}
                    style={{
                      fontFamily: FONT_MONO,
                      fontSize: 11,
                      fontWeight: 600,
                      color: "#fff",
                      background: T.alert,
                      border: "none",
                      borderRadius: 3,
                      padding: "3px 10px",
                      cursor: "pointer",
                    }}
                  >
                    eliminar
                  </button>
                </div>
              </div>
            )}
            {modo === "semanal" ? (
              <DiasPorBloque sectores={sectores} riegos={riegosSemana} setRiegos={setRiegosSemana} activo={activo} setBloquesSel={setBloquesSel} />
            ) : (
            <div style={{ maxHeight: 168, overflowY: "auto", border: `1px solid ${T.lineSoft}`, borderRadius: 3, padding: "4px 6px", marginBottom: 10 }}>
              {sectores.map((g) => {
                const todos = g.bloques.every((b) => activo(b.id));
                return (
                  <div key={g.sector} style={{ marginBottom: 3 }}>
                    <button
                      onClick={() => toggleSector(g)}
                      style={{
                        fontFamily: FONT_MONO,
                        fontSize: 11,
                        fontWeight: 600,
                        letterSpacing: 0.5,
                        color: todos ? T.crop : T.muted,
                        background: "none",
                        border: "none",
                        cursor: "pointer",
                        padding: "2px 0",
                      }}
                    >
                      SECTOR {g.sector}
                    </button>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                      {g.bloques.map((b) => (
                        <button
                          key={b.id}
                          onClick={() => toggle(b.id)}
                          style={{
                            fontFamily: FONT_MONO,
                            fontSize: 11,
                            color: activo(b.id) ? T.ink : T.faint,
                            background: activo(b.id) ? T.cropSoft : T.bg,
                            border: `1px solid ${activo(b.id) ? T.crop : T.line}`,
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
                );
              })}
            </div>
            )}
          </>
        ) : (
          <p style={{ fontFamily: FONT_SANS, fontSize: 11, color: T.muted, margin: "0 0 12px" }}>
            Reparte los riegos según la demanda de ETo del mes y el % de reposición de la zona, en las
            semanas visibles.
          </p>
        )}

        <p style={{ fontFamily: FONT_SANS, fontSize: 11, color: T.faint, margin: "0 0 10px" }}>
          Conserva los riegos ya registrados; si hay celdas escritas a mano, pregunta antes de
          reemplazarlas.
        </p>

        {error && (
          <p style={{ fontFamily: FONT_SANS, fontSize: 11, color: T.alert, margin: "0 0 10px" }}>{error}</p>
        )}

        <button
          onClick={onGenerar}
          disabled={generando}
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
            cursor: generando ? "default" : "pointer",
          }}
        >
          {generando ? "generando…" : "generar"}
        </button>
      </div>
    </>
  );
}

/** Los riegos por semana con que alcanza para no pasar de `maxSecos` días seguidos sin riego. */
const riegosMinimos = (maxSecos: number) => Math.ceil(7 / (maxSecos + 1));

/**
 * Días por semana de cada bloque: se elige un número y se tocan los bloques que
 * lo llevan (o de a sector, zona o todos). Los que no se planifican quedan apagados.
 */
function DiasPorBloque({
  sectores,
  riegos,
  setRiegos,
  activo,
  setBloquesSel,
}: {
  sectores: Grupo[];
  riegos: RiegosSemana;
  setRiegos: (r: RiegosSemana) => void;
  activo: (id: string) => boolean;
  setBloquesSel: (s: Set<string>) => void;
}) {
  /** Días con que se marca; 0 = no planificar. */
  const [marca, setMarca] = useState(7);
  // El automático necesita la zona del bloque (el Clonal no tiene).
  const bloques = sectores.flatMap((g) => g.bloques.flatMap((b) => {
    const zona = zonaDe(b);
    return zona ? [{ id: b.id, codigo: b.codigo, sector: g.sector, zona }] : [];
  }));
  // Con menos riegos que estos no hay cómo evitar más días secos seguidos.
  const min = riegosMinimos(riegos.maxSecos);
  const diasDe = (b: (typeof bloques)[number]) => (activo(b.id) ? diasDeRiego(riegos, b) : 0);

  const marcar = (cuales: typeof bloques) => {
    const ids = new Set(cuales.map((b) => b.id));
    const quedan = bloques.filter((b) => (ids.has(b.id) ? marca > 0 : activo(b.id)));
    if (!quedan.length) return; // sin ninguno, la selección vacía significa «todos»
    setBloquesSel(quedan.length === bloques.length ? new Set() : new Set(quedan.map((b) => b.id)));
    if (marca) setRiegos({ ...riegos, bloques: { ...riegos.bloques, ...Object.fromEntries(cuales.map((b) => [b.id, marca])) } });
  };
  const cuenta = [7, 6, 5, 4, 3, 2, 1, 0].map((n) => [n, bloques.filter((b) => diasDe(b) === n).length]).filter(([, c]) => c > 0);
  const enlace: React.CSSProperties = { fontFamily: FONT_MONO, fontSize: 11, color: T.water, background: "none", border: "none", cursor: "pointer", padding: 0 };

  return (
    <>
      <div style={rotulo}>DÍAS CON RIEGO</div>
      <Numeros etiqueta="días con riego" valores={[1, 2, 3, 4, 5, 6, 7]} valor={marca} permitido={(n) => n >= min} onElegir={setMarca} />
      <div style={rotulo}>DÍAS SIN RIEGO</div>
      <Numeros
        etiqueta="días sin riego"
        valores={[0, 1, 2, 3, 4, 5, 6]}
        valor={marca ? 7 - marca : -1}
        permitido={(n) => 7 - n >= min}
        onElegir={(n) => setMarca(7 - n)}
      />
      <div style={{ ...rotulo, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "baseline" }}>
        <span style={{ color: T.ink, fontWeight: 600 }}>{marca ? `MARCAR CON ${marca} DÍAS` : "NO PLANIFICAR"}</span>
        <button onClick={() => marcar(bloques.filter((b) => b.zona === "PONIENTE"))} style={enlace}>poniente</button>
        <button onClick={() => marcar(bloques.filter((b) => b.zona === "ORIENTE"))} style={enlace}>oriente</button>
        <button onClick={() => (marca ? setMarca(0) : setMarca(7))} style={{ ...enlace, color: T.muted, marginLeft: "auto" }}>
          {marca ? "no planificar" : "volver a marcar"}
        </button>
      </div>
      <div style={{ maxHeight: 230, overflowY: "auto", border: `1px solid ${T.lineSoft}`, borderRadius: 3, padding: "4px 6px", marginBottom: 6 }}>
        {sectores.map((g) => {
          const suyos = bloques.filter((b) => b.sector === g.sector);
          if (!suyos.length) return null;
          return (
            <div key={g.sector} style={{ marginBottom: 5 }}>
              <button onClick={() => marcar(suyos)} style={{ ...enlace, fontWeight: 600, letterSpacing: 0.5, color: T.muted, padding: "2px 0" }}>
                SECTOR {g.sector}
              </button>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                {suyos.map((b) => {
                  const n = diasDe(b);
                  const igual = n === marca;
                  return (
                    <button
                      key={b.id}
                      onClick={() => marcar([b])}
                      aria-pressed={igual}
                      aria-label={`${b.codigo}, ${n ? `${n} días` : "sin planificar"}`}
                      style={{
                        fontFamily: FONT_MONO,
                        fontSize: 11,
                        color: n ? T.ink : T.faint,
                        background: igual && n ? T.cropSoft : T.bg,
                        border: `1px solid ${igual && n ? T.crop : T.line}`,
                        borderRadius: 2,
                        padding: "2px 5px",
                        cursor: "pointer",
                      }}
                    >
                      {b.codigo} <b style={{ color: igual && n ? T.crop : T.muted }}>{n || "–"}</b>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <div style={{ ...rotulo, marginBottom: 10 }}>{cuenta.map(([n, c]) => (n ? `${n} días: ${c}` : `sin planificar: ${c}`)).join(" · ")}</div>
      <div style={rotulo}>DÍAS SEGUIDOS SIN RIEGO, COMO MÁXIMO</div>
      <Numeros
        etiqueta="máximo de días seguidos sin riego"
        valores={[1, 2, 3, 4]}
        valor={riegos.maxSecos}
        onElegir={(maxSecos) => {
          const m = riegosMinimos(maxSecos);
          const sube = (n: number) => Math.max(m, n);
          setRiegos({
            maxSecos,
            oriente: sube(riegos.oriente),
            poniente: sube(riegos.poniente),
            bloques: Object.fromEntries(Object.entries(riegos.bloques ?? {}).map(([id, n]) => [id, sube(n)])),
          });
          if (marca) setMarca(sube(marca));
        }}
      />
    </>
  );
}

/** Fila de números para elegir uno. */
function Numeros({
  etiqueta,
  valores,
  valor,
  permitido = () => true,
  sufijo = "",
  onElegir,
}: {
  etiqueta: string;
  valores: number[];
  valor: number;
  permitido?: (n: number) => boolean;
  sufijo?: string;
  onElegir: (n: number) => void;
}) {
  return (
    <div role="group" aria-label={etiqueta} style={{ display: "flex", gap: 5, marginBottom: 10 }}>
      {valores.map((n) => (
        <button
          key={n}
          onClick={() => onElegir(n)}
          disabled={!permitido(n)}
          aria-pressed={valor === n}
          style={{
            flex: 1,
            fontFamily: FONT_MONO,
            fontSize: 12,
            color: valor === n ? "#fff" : T.inkSoft,
            background: valor === n ? T.crop : T.bg,
            border: `1px solid ${valor === n ? T.crop : T.line}`,
            borderRadius: 3,
            padding: "6px 0",
            cursor: permitido(n) ? "pointer" : "default",
            opacity: permitido(n) ? 1 : 0.35,
          }}
        >
          {n}
          {sufijo}
        </button>
      ))}
    </div>
  );
}

function OpcionModo({
  activo,
  onClick,
  children,
}: {
  activo: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      style={{
        flex: 1,
        fontFamily: FONT_MONO,
        fontSize: 11,
        color: activo ? T.crop : T.inkSoft,
        background: activo ? T.cropSoft : T.bg,
        border: `1px solid ${activo ? T.crop : T.line}`,
        borderRadius: 3,
        padding: "6px 4px",
        cursor: "pointer",
      }}
    >
      {children}
    </button>
  );
}

function ConflictoDialog({
  resultados,
  codigos,
  onReemplazar,
  onConservar,
  onCancelar,
}: {
  resultados: ResultadoSemana[];
  codigos: Map<string, string>;
  onReemplazar: () => void;
  onConservar: () => void;
  onCancelar: () => void;
}) {
  const conf = resultados.flatMap((r) => r.res.conflictos);
  const afectados = [...new Set(conf.map((c) => c.bloqueId))].map((id) => codigos.get(id) ?? id);
  return (
    <div onClick={onCancelar} style={overlay}>
      <div onClick={(e) => e.stopPropagation()} style={{ ...popoverCard, width: 380 }}>
        <div style={{ padding: "16px 18px" }}>
          <div style={{ fontFamily: FONT_DISPLAY, fontSize: 14, fontWeight: 600, color: T.ink, marginBottom: 8 }}>
            Ya hay riegos escritos
          </div>
          <p style={{ fontFamily: FONT_SANS, fontSize: 12.5, color: T.inkSoft, margin: "0 0 8px", lineHeight: 1.5 }}>
            El plan automático cambiaría <strong>{conf.length}</strong>{" "}
            {conf.length === 1 ? "celda" : "celdas"} en {afectados.slice(0, 6).join(", ")}
            {afectados.length > 6 ? " …" : ""}.
          </p>
          <p style={{ fontFamily: FONT_SANS, fontSize: 11.5, color: T.muted, margin: 0 }}>
            "Conservar manuales" mantiene lo que editaste a mano y solo llena el resto.
          </p>
        </div>
        <footer style={{ ...popoverFoot, gap: 8, flexWrap: "wrap" }}>
          <GhostButton onClick={onCancelar}>cancelar</GhostButton>
          <div style={{ flex: 1 }} />
          <GhostButton onClick={onConservar}>conservar manuales</GhostButton>
          <button
            onClick={onReemplazar}
            style={{
              fontFamily: FONT_MONO,
              fontSize: 11,
              fontWeight: 600,
              color: "#fff",
              background: T.alert,
              border: "none",
              borderRadius: 3,
              padding: "6px 14px",
              cursor: "pointer",
            }}
          >
            reemplazar todo
          </button>
        </footer>
      </div>
    </div>
  );
}

function AyudaContextualPie({ campoId, mes }: { campoId: string; mes: number }) {
  const q = useAsync(() => api.ayudaContextual(campoId, mes), [campoId, mes]);
  const [items, setItems] = useState<AyudaContextual[] | null>(null);
  useEffect(() => {
    if (q.data) setItems(q.data);
  }, [q.data]);
  const [editar, setEditar] = useState<string | null>(null);
  const [borrador, setBorrador] = useState("");
  const { soloLectura } = useCampo();

  if (!items?.length) return null;

  const guardar = async (it: AyudaContextual) => {
    const actualizado = { ...it, texto: borrador };
    setItems((prev) => (prev ?? []).map((x) => (x.zona === it.zona ? actualizado : x)));
    setEditar(null);
    await api.guardarAyudaContextual(campoId, [actualizado]);
  };

  return (
    <div className="rejilla-movil" style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))" }}>
      {items.map((it) => (
        <div key={it.zona} style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 4, padding: "10px 13px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
            <span style={{ fontFamily: FONT_MONO, fontSize: 11, fontWeight: 600, letterSpacing: 0.6, color: T.inkSoft }}>
              {it.zona} · {NOM_MES[mes - 1].toUpperCase()}
            </span>
            {soloLectura ? null : editar === it.zona ? (
              <button
                onClick={() => guardar(it)}
                style={{ fontFamily: FONT_MONO, fontSize: 11, color: T.crop, background: "none", border: "none", cursor: "pointer" }}
              >
                guardar
              </button>
            ) : (
              <button
                onClick={() => {
                  setEditar(it.zona);
                  setBorrador(it.texto);
                }}
                style={{ fontFamily: FONT_MONO, fontSize: 11, color: T.water, background: "none", border: "none", cursor: "pointer" }}
              >
                editar
              </button>
            )}
          </div>
          {editar === it.zona ? (
            <textarea
              value={borrador}
              onChange={(e) => setBorrador(e.target.value)}
              rows={3}
              autoFocus
              style={{
                width: "100%",
                resize: "vertical",
                fontFamily: FONT_SANS,
                fontSize: 12,
                color: T.ink,
                border: `1px solid ${T.line}`,
                borderRadius: 3,
                padding: "6px 8px",
                boxSizing: "border-box",
              }}
            />
          ) : (
            <p style={{ fontFamily: FONT_SANS, fontSize: 12, color: T.inkSoft, margin: 0, lineHeight: 1.5 }}>
              {it.texto || <span style={{ color: T.faint }}>—</span>}
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

function NumCell({
  etiqueta,
  value,
  onChange,
  r,
  c,
  step,
  placeholder,
  emphasize,
  tono,
  medidas,
}: {
  /** Nombre accesible de la celda: "6001P, vie 9 oct". */
  etiqueta: string;
  value: number | null;
  onChange: (n: number | null) => void;
  r: number;
  c: number;
  step: number;
  placeholder?: string;
  emphasize?: boolean;
  /** Celda de horas de riego: relleno según las horas (ver `tonoCelda`). Sin esto, celda de clima. */
  tono?: TonoCelda;
  medidas?: MedidasGrilla;
}) {
  const { soloLectura } = useCampo();
  const riego = tono && medidas ? { tono, medidas } : null;
  return (
    <input
      className="grilla-num"
      aria-label={etiqueta}
      readOnly={soloLectura}
      type="number"
      inputMode="decimal"
      step={step}
      min={0}
      data-r={r}
      data-c={c}
      value={value ?? ""}
      placeholder={placeholder}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        const v = e.target.value.trim();
        onChange(v === "" ? null : Math.max(0, Number(v.replace(",", "."))));
      }}
      style={{
        display: "block",
        width: "100%",
        boxSizing: "border-box",
        // alto de la fila menos el aire de la celda y su línea inferior
        height: riego ? riego.medidas.altoFila - 2 * riego.medidas.margenCelda - 1 : undefined,
        border: "none",
        borderRadius: riego ? riego.medidas.radioCelda : 0,
        background: riego?.tono.fondo ?? "transparent",
        boxShadow: riego?.tono.contorno ? `inset 0 0 0 1.5px ${riego.tono.contorno}` : undefined,
        textAlign: "center",
        fontFamily: FONT_MONO,
        fontSize: riego ? riego.medidas.fuenteCelda : 12,
        fontWeight: emphasize ? 600 : riego ? 500 : 400,
        color: riego ? riego.tono.texto : value == null ? T.faint : T.inkSoft,
        padding: riego ? "0 2px" : "6px 2px",
        fontVariantNumeric: "tabular-nums",
        // sin flechas de spinner — a este ancho le comen espacio al número
        MozAppearance: "textfield",
      }}
    />
  );
}

/* -------------------------------------------------------------------- estilos */

const barra: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 10,
  background: T.surface,
  border: `1px solid ${T.line}`,
  borderRadius: 4,
  padding: "9px 12px",
  flexWrap: "wrap",
};
const grilla: React.CSSProperties = {
  background: T.surface,
  border: `1px solid ${T.line}`,
  borderRadius: 4,
  overflow: "auto",
  // acota el alto: así la barra de scroll horizontal queda siempre a la vista
  // (no al final de una tabla de 2000px). La cabecera se pega arriba (sticky).
  maxHeight: ALTO_GRILLA,
  // comparte la fila con el panel del bloque: toma el ancho que quede
  flex: 1,
  minWidth: 0,
};
const navBtn: React.CSSProperties = {
  display: "grid",
  placeItems: "center",
  width: 28,
  height: 28,
  border: `1px solid ${T.line}`,
  borderRadius: 3,
  background: T.surface,
  color: T.inkSoft,
  cursor: "pointer",
};
const rotulo: React.CSSProperties = {
  fontFamily: FONT_MONO,
  fontSize: 11,
  letterSpacing: 0.5,
  color: T.muted,
  marginBottom: 6,
};
const inputFecha: React.CSSProperties = {
  flex: 1,
  fontFamily: FONT_MONO,
  fontSize: 11,
  color: T.ink,
  background: T.bg,
  border: `1px solid ${T.line}`,
  borderRadius: 3,
  padding: "4px 6px",
  minWidth: 0,
};
const overlay: React.CSSProperties = {
  position: "fixed",
  inset: 0,
  background: "rgba(21,33,63,0.35)",
  display: "grid",
  placeItems: "center",
  zIndex: 40,
  padding: 20,
};
const popoverCard: React.CSSProperties = {
  background: T.surface,
  border: `1px solid ${T.line}`,
  borderRadius: 6,
  boxShadow: "0 20px 50px rgba(21,33,63,0.25)",
  overflow: "hidden",
};
const popoverFoot: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  padding: "10px 14px",
  borderTop: `1px solid ${T.lineSoft}`,
};
const thBase: React.CSSProperties = {
  fontFamily: FONT_SANS,
  fontSize: 11.5,
  fontWeight: 500,
  lineHeight: 1.25,
  color: T.muted,
  textAlign: "center",
  padding: "7px 4px",
  borderBottom: `1px solid ${T.lineSoft}`,
  background: T.surface,
  zIndex: 2,
};
const stickyL: React.CSSProperties = {
  position: "sticky",
  left: 0,
  background: T.surface,
  zIndex: 6,
  boxShadow: `inset -1px 0 0 ${T.line}`,
};
const tdClima: React.CSSProperties = {
  fontFamily: FONT_MONO,
  fontSize: 12,
  textAlign: "center",
  padding: 0,
};
/** Rótulo de una fila de clima (columna fija de la izquierda). */
const rotuloClima: React.CSSProperties = {
  fontFamily: FONT_SANS,
  fontSize: 11.5,
  textAlign: "left",
  paddingLeft: 12,
  color: T.muted,
};
/** Celda de la columna de reposición en una fila de clima. */
const notaClima: React.CSSProperties = {
  fontFamily: FONT_SANS,
  fontSize: 11.5,
  textAlign: "left",
  paddingLeft: 12,
  color: T.muted,
  backgroundColor: T.surface,
  borderLeft: `1px solid ${T.lineSoft}`,
};
const tdBloque: React.CSSProperties = {
  padding: 0,
  boxSizing: "border-box",
  borderBottom: `1px solid ${T.line}`,
  whiteSpace: "nowrap",
};
/** Línea que cierra cada celda por la izquierda; más marcada entre semanas. */
const bordeIzq = (semana: number, dia: number): string =>
  semana > 0 && dia === 0 ? `2px solid ${LINEA_SEMANA}` : `1px solid ${T.line}`;
const tdCell: React.CSSProperties = {
  padding: 0,
  // el alto de la fila incluye el aire de la celda y su línea
  boxSizing: "border-box",
  borderBottom: `1px solid ${T.line}`,
};
