/**
 * La planilla en sí: barra de navegación/acciones + la grilla multi-semana
 * (scroll horizontal, cabecera y columna de bloque `sticky`) + los popovers y
 * diálogos de edición rápida. Extract puramente visual desde `Planificacion`
 * — toda la lógica vive en los hooks de `./hooks`; este componente solo
 * calcula lo que hace falta para *dibujar* (reposición, alertas, filtro) y
 * arma el JSX. Ver PLANIFICACION_DISEÑO.md §7.
 */
import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Calendar, ChevronLeft, ChevronRight, LineChart, Users, Wand2, X } from "lucide-react";
import { FONT_DISPLAY, FONT_MONO, FONT_SANS, T } from "@/design/tokens";
import { CodigoBloque, GhostButton, Meter } from "@/design/primitives";
import { Shell } from "@/layout/Shell";
import { api } from "@/api";
import type {
  AnotacionCelda,
  AyudaContextual,
  Bloque,
  ColorCelda,
  ModoAuto,
  OrigenCelda,
} from "@/api";
import { useAsync } from "@/lib/useAsync";
import { useCampo } from "@/context/CampoProvider";
import { calcularSemana, etoEfectivo, type ResumenSemana } from "@/lib/reposicion";
import { COLOR_CELDA, COLORES_CELDA } from "@/lib/coloresCelda";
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
import { nulos, SECTORES, type Grupo, type ResultadoSemana } from "./planUtils";
import type { UsePlanesSemanaResult } from "./hooks/usePlanesSemana";
import type { UseAutoPlanResult } from "./hooks/useAutoPlan";
import type { UseEtoHistoricoResult } from "./hooks/useEtoHistorico";
import type { RiegoLargoPatch, UseRiegoLargoResult } from "./hooks/useRiegoLargo";
import type { UseEdicionContextualResult } from "./hooks/useEdicionContextual";

const COLS_SEM = 8; // 7 días + reposición

// Anchos fijos de columna (px). `table-layout: fixed` + estos anchos evitan
// que, con varias semanas visibles, `table-layout: auto` comprima las
// columnas por debajo de lo que necesita el contenido (ej. "2.65" recortado
// a "2,") — el ancho declarado en las cabeceras dejaba de respetarse al
// crecer el número de columnas.
const COL_BLOQUE = 108;
const COL_DIA = 46;
// La celda de reposición no es solo texto: barra + % (Meter, 88px de por sí)
// + gap + días regados + lluvia opcional ("3d ↓12,5"). 96 alcanzaba justo
// para el caso sin lluvia; con `table-layout: fixed` el contenido más largo
// no tiene dónde desbordar sin pisar la columna siguiente.
const COL_REP = 150;

/** Celda de cabecera fija a la izquierda (esquina + rótulos ET0/Lluvia). */
const headL = (z: number): React.CSSProperties => ({
  position: "sticky",
  left: 0,
  zIndex: z,
  background: T.surface,
  boxShadow: `inset -1px 0 0 ${T.line}`,
});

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
  const { planes, cargando, setHora, setClima, setHorasDisponibles, setAnotacion } = plan;
  const [capacidadAbierto, setCapacidadAbierto] = useState(false);
  const {
    autoAbierto, setAutoAbierto, modoAuto, setModoAuto, frecuenciaDias, setFrecuenciaDias,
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
  // Bloques ya con horas>0 en la grilla semanal para una fecha cualquiera
  // (no solo la abierta), agrupados por sector — para arrancar "Programación
  // diaria" ya relleno cuando el día no tiene un programa propio guardado, y
  // también para sembrar el día destino al mover un riego hacia otro día que
  // tampoco tenga nada guardado todavía (ver `ProgramaDiarioPopover` /
  // `useProgramaDiario`). Si la fecha cae en una semana no cargada, no hay
  // nada que devolver — se sigue igual, solo que ese día arranca vacío.
  const bloquesPorSectorFecha = useCallback(
    (fecha: string): Record<string, string[]> => {
      const s = semanas.find((s) => s.dias.includes(fecha));
      const p = s ? planes[s.lunes] : undefined;
      if (!s || !p) return {};
      const idx = s.dias.indexOf(fecha);
      const out: Record<string, string[]> = {};
      for (const b of bloques) {
        const h = p.horas[b.id]?.[idx];
        if (h != null && h > 0) (out[b.sector] ??= []).push(b.codigo);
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
    if (/^\d/.test(filtro)) return sectores.filter((g) => g.sector === filtro);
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

  const mesActual = Number(base.dias[3].slice(5, 7));
  const codigos = useMemo(() => new Map(bloques.map((b) => [b.id, b.codigo])), [bloques]);
  const colTotal = 1 + semanas.length * COLS_SEM;
  // Ancho exacto de la tabla = suma de sus columnas. Se lo damos explícito
  // (junto con table-layout: fixed) para que el navegador no lo recalcule
  // solo — con auto/minWidth nomás, al crecer el número de semanas terminaba
  // comprimiendo columnas por debajo de su ancho declarado.
  const anchoTabla = COL_BLOQUE + semanas.length * (7 * COL_DIA + COL_REP);

  return (
    <Shell titulo="Planificación" ancho="completo">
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
            <div style={{ fontFamily: FONT_MONO, fontSize: 10.5, color: T.muted, marginTop: 1 }}>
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
            <span style={{ fontFamily: FONT_MONO, fontSize: 10, color: T.muted }}>SEMANAS</span>
            {[1, 2, 3, 4].map((n) => (
              <button
                key={n}
                onClick={() => setNSemanas(n)}
                style={{
                  fontFamily: FONT_MONO,
                  fontSize: 11.5,
                  width: 24,
                  height: 24,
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
            style={{
              fontFamily: FONT_MONO,
              fontSize: 10.5,
              color: filtro ? T.crop : T.inkSoft,
              background: filtro ? T.cropSoft : T.bg,
              border: `1px solid ${filtro ? T.crop : T.line}`,
              borderRadius: 3,
              padding: "4px 6px",
            }}
          >
            <option value="">todos los bloques</option>
            {sectores.map((g) => (
              <option key={g.sector} value={g.sector}>
                sector {g.sector}
              </option>
            ))}
            <option value="largo">con riego largo</option>
            <option value="bajo">bajo meta</option>
            <option value="sobre">sobre meta</option>
          </select>

          {!soloLectura && <div style={{ position: "relative" }}>
            <BtnAccion onClick={() => setAutoAbierto((v) => !v)} activo={autoAbierto}>
              <Wand2 size={13} /> planificar automático
            </BtnAccion>
            {autoAbierto && (
              <AutoPopover
                modo={modoAuto}
                setModo={setModoAuto}
                frecuenciaDias={frecuenciaDias}
                setFrecuenciaDias={setFrecuenciaDias}
                rango={rango}
                setRango={setRango}
                sectores={sectores}
                bloquesSel={bloquesSel}
                setBloquesSel={setBloquesSel}
                onGenerar={generar}
                onVaciarRango={vaciarRango}
                generando={generando}
                error={errorAuto}
                onCerrar={() => setAutoAbierto(false)}
              />
            )}
          </div>}
          <BtnAccion onClick={() => setEtoAbierto(true)}>
            <LineChart size={13} /> ETo histórico
          </BtnAccion>
          <BtnAccion onClick={() => setCapacidadAbierto(true)}>
            <Users size={13} /> capacidad de turnos
          </BtnAccion>
        </div>

        {cargando ? (
          <div style={{ padding: 40, color: T.muted, fontFamily: FONT_SANS }}>Cargando…</div>
        ) : (
          <div ref={gridRef} onKeyDown={onKeyGrid} style={grilla}>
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
                <col style={{ width: COL_BLOQUE }} />
                {semanas.map((s) => (
                  <Fragment key={s.lunes}>
                    {s.dias.map((d) => (
                      <col key={d} style={{ width: COL_DIA }} />
                    ))}
                    <col style={{ width: COL_REP }} />
                  </Fragment>
                ))}
              </colgroup>
              <thead style={{ position: "sticky", top: 0, zIndex: 15 }}>
                {/* rótulo de cada semana */}
                <tr>
                  <th style={{ ...thBase, ...headL(20), textAlign: "left" }} rowSpan={2}>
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
                          padding: "5px 8px 5px 12px",
                          background: T.bg,
                          boxShadow: `${wi > 0 ? `inset 2px 0 0 ${T.line}, ` : ""}inset 0 -1px 0 ${T.lineSoft}`,
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ fontFamily: FONT_DISPLAY, fontSize: 12, fontWeight: 600, color: T.ink }}>
                            Semana {s.numero} · {s.etiqueta}
                          </span>
                          {c && (
                            <span style={{ fontFamily: FONT_MONO, fontSize: 10, color: T.faint, textTransform: "none", letterSpacing: 0 }}>
                              rep {c.reposicionPromedio}% · {c.horasTotales} h
                              {c.lluviaTotal > 0 ? ` · ${c.lluviaTotal} mm lluvia` : ""}
                              {planes[s.lunes]?.guardado ? " · guardado" : ""}
                            </span>
                          )}
                          <div style={{ flex: 1 }} />
                          <button
                            onClick={(e) => {
                              const r = e.currentTarget.getBoundingClientRect();
                              setMenuSemana((m) =>
                                m?.lunes === s.lunes ? null : { lunes: s.lunes, x: r.right, y: r.bottom },
                              );
                            }}
                            style={{
                              fontFamily: FONT_MONO,
                              fontSize: 13,
                              lineHeight: 1,
                              color: T.muted,
                              background: "none",
                              border: "none",
                              cursor: "pointer",
                              padding: "2px 4px",
                            }}
                            title="acciones de la semana"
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
                        const esHoy = d === isoHoy();
                        const pasado = d < isoHoy();
                        return (
                          <th
                            key={d}
                            onClick={() => setProgramaDiarioFecha(d)}
                            title="programación diaria de este día"
                            style={{
                              ...thBase,
                              width: 40,
                              padding: "4px 3px",
                              cursor: "pointer",
                              background: esHoy ? T.cropSoft : esFinde(d) ? T.bg : T.surface,
                              color: esHoy ? T.crop : pasado ? T.faint : T.muted,
                              boxShadow: `${wi > 0 && di === 0 ? `inset 2px 0 0 ${T.line}, ` : ""}inset 0 -1px 0 ${T.lineSoft}`,
                            }}
                          >
                            {dia}
                            <br />
                            <span style={{ fontWeight: 600, color: esHoy ? T.crop : T.inkSoft }}>{num}</span>
                          </th>
                        );
                      })
                      .concat(
                        <th
                          key={`${s.lunes}-rep`}
                          style={{
                            ...thBase,
                            width: 96,
                            textAlign: "left",
                            paddingLeft: 10,
                            boxShadow: `inset 0 -1px 0 ${T.lineSoft}`,
                          }}
                        >
                          reposición
                        </th>,
                      ),
                  )}
                </tr>
                {/* ET0 teórico */}
                <tr>
                  <td style={{ ...tdClima, ...headL(18), textAlign: "left", color: T.muted }} title="calculado a partir del ETo histórico">
                    ET0 teórico
                  </td>
                  {semanas.map((s, wi) => {
                    const p = planes[s.lunes];
                    return [
                      ...p.et0.map((v, i) => (
                        <td
                          key={`${s.lunes}-et0-${i}`}
                          style={{
                            ...tdClima,
                            background: esFinde(s.dias[i]) ? T.bg : T.surface,
                            boxShadow: wi > 0 && i === 0 ? `inset 2px 0 0 ${T.line}` : undefined,
                          }}
                        >
                          <NumCell value={v} onChange={(n) => setClima(s.lunes, "et0", i, n)} r={-3} c={wi * COLS_SEM + i} step={0.1} placeholder="·" />
                        </td>
                      )),
                      <td key={`${s.lunes}-et0-r`} style={{ ...tdClima, background: T.surface, textAlign: "left", paddingLeft: 10, color: T.faint }}>
                        {calcs[s.lunes] ? `dem ${calcs[s.lunes].demanda}` : ""}
                      </td>,
                    ];
                  })}
                </tr>
                {/* ET0 real — medido de verdad (WiseConn/DropControl); "–" sin dato aún */}
                <tr>
                  <td style={{ ...tdClima, ...headL(18), textAlign: "left", color: T.muted }} title="medido (estación / WiseConn-DropControl). Sin dato = usa el teórico">
                    ET0 real
                  </td>
                  {semanas.map((s, wi) => {
                    const p = planes[s.lunes];
                    return [
                      ...p.et0Real.map((v, i) => (
                        <td
                          key={`${s.lunes}-et0r-${i}`}
                          style={{
                            ...tdClima,
                            background: esFinde(s.dias[i]) ? T.bg : T.surface,
                            boxShadow: wi > 0 && i === 0 ? `inset 2px 0 0 ${T.line}` : undefined,
                          }}
                        >
                          <NumCell value={v} onChange={(n) => setClima(s.lunes, "et0Real", i, n)} r={-2} c={wi * COLS_SEM + i} step={0.1} placeholder="–" />
                        </td>
                      )),
                      <td key={`${s.lunes}-et0r-r`} style={{ ...tdClima, background: T.surface }} />,
                    ];
                  })}
                </tr>
                {/* Lluvia */}
                <tr>
                  <td style={{ ...tdClima, ...headL(18), textAlign: "left", color: T.muted }}>Lluvia</td>
                  {semanas.map((s, wi) => {
                    const p = planes[s.lunes];
                    return [
                      ...p.lluvia.map((v, i) => (
                        <td
                          key={`${s.lunes}-ll-${i}`}
                          style={{
                            ...tdClima,
                            background: esFinde(s.dias[i]) ? T.bg : T.surface,
                            boxShadow: `${wi > 0 && i === 0 ? `inset 2px 0 0 ${T.line}, ` : ""}inset 0 -1px 0 ${T.line}`,
                          }}
                        >
                          <NumCell value={v} onChange={(n) => setClima(s.lunes, "lluvia", i, n)} r={-1} c={wi * COLS_SEM + i} step={1} placeholder="0" />
                        </td>
                      )),
                      <td key={`${s.lunes}-ll-r`} style={{ ...tdClima, background: T.surface, boxShadow: `inset 0 -1px 0 ${T.line}` }} />,
                    ];
                  })}
                </tr>
              </thead>
              <tbody>
                {sectoresVista.map((g) => (
                  <SectorFila key={g.sector} sector={g.sector} colSpan={colTotal}>
                    {g.bloques.map((b, ri) => {
                      const alerta = alertaBloque.get(b.id) ?? null;
                      const largoSemana = semanas.some((s) => planes[s.lunes]?.riegoLargoDia[b.id] != null);
                      return (
                      <tr key={b.id}>
                        <td
                          style={{ ...tdBloque, ...stickyL, cursor: "pointer" }}
                          onClick={() => !soloLectura && setFilaEditar(b.id)}
                          title="editar este bloque"
                        >
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                            {alerta && (
                              <span
                                title={
                                  alerta === "bajo"
                                    ? "reposición bajo meta en las semanas visibles"
                                    : "reposición sobre meta en las semanas visibles"
                                }
                                style={{
                                  width: 6,
                                  height: 6,
                                  borderRadius: 999,
                                  flexShrink: 0,
                                  background: alerta === "bajo" ? T.alert : T.water,
                                }}
                              />
                            )}
                            <CodigoBloque codigo={b.codigo} />
                            {largoSemana && (
                              <span style={{ fontFamily: FONT_MONO, fontSize: 8.5, fontWeight: 700, color: T.soil }}>
                                RL
                              </span>
                            )}
                          </span>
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
                              return (
                                <td
                                  key={`${s.lunes}-${di}`}
                                  onDoubleClick={() =>
                                    !soloLectura && setAnotEditar({ lunes: s.lunes, bloqueId: b.id, dia: di })
                                  }
                                  style={{
                                    ...tdCell,
                                    position: "relative",
                                    borderLeft:
                                      wi > 0 && di === 0
                                        ? `2px solid ${T.line}`
                                        : `1px solid ${T.lineSoft}`,
                                    background: col
                                      ? col.bg
                                      : esFinde(s.dias[di])
                                        ? T.bg
                                        : undefined,
                                    boxShadow: largoDia === di ? `inset 0 0 0 1.5px ${T.soil}` : undefined,
                                  }}
                                >
                                  <NumCell
                                    value={h}
                                    onChange={(n) => setHora(s.lunes, b.id, di, n)}
                                    r={rowIdx}
                                    c={wi * COLS_SEM + di}
                                    step={0.5}
                                    placeholder="·"
                                    emphasize={(h ?? 0) >= 4}
                                    origen={origen[di]}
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
                                        borderTop: `6px solid ${col?.punto ?? T.ink}`,
                                        borderLeft: "6px solid transparent",
                                      }}
                                    />
                                  )}
                                </td>
                              );
                            }),
                            <td
                              key={`${s.lunes}-rep`}
                              style={{ borderBottom: `1px solid ${T.lineSoft}`, padding: "3px 8px 3px 10px", whiteSpace: "nowrap" }}
                            >
                              {fila && fila.mmRecuperados > 0 ? (
                                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                                  <Meter pct={fila.reposicionPct} width={44} />
                                  <span style={{ fontFamily: FONT_MONO, fontSize: 9, color: T.faint }}>
                                    {fila.diasRegados > 0 ? `${fila.diasRegados}d` : ""}
                                    {fila.mmLluvia > 0 ? (
                                      <span style={{ color: T.water }}> {fila.mmLluvia}↓</span>
                                    ) : null}
                                  </span>
                                </div>
                              ) : (
                                <span style={{ fontFamily: FONT_MONO, fontSize: 10, color: T.faint }}>—</span>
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
                      fontFamily: FONT_MONO,
                      fontSize: 9.5,
                      color: T.muted,
                      borderTop: `1px solid ${T.line}`,
                    }}
                  >
                    Σ día
                  </td>
                  {semanas.map((s, wi) => {
                    const tot = totalesPorSemana[s.lunes] ?? { horas: new Array(7).fill(0), m3h: new Array(7).fill(0) };
                    return [
                      ...tot.horas.map((h, di) => (
                        <td
                          key={`${s.lunes}-tot-${di}`}
                          title={`${h} h · ${tot.m3h[di].toLocaleString("es-CL")} m³/h`}
                          style={{
                            ...tdCell,
                            textAlign: "center",
                            padding: "3px 2px",
                            background: T.bgDeep,
                            borderTop: `1px solid ${T.line}`,
                            borderLeft: wi > 0 && di === 0 ? `2px solid ${T.line}` : `1px solid ${T.lineSoft}`,
                            fontFamily: FONT_MONO,
                            fontSize: 9,
                            color: h > 0 ? T.inkSoft : T.faint,
                          }}
                        >
                          {h > 0 ? h : "·"}
                        </td>
                      )),
                      <td
                        key={`${s.lunes}-tot-r`}
                        style={{
                          ...tdCell,
                          background: T.bgDeep,
                          borderTop: `1px solid ${T.line}`,
                          padding: "3px 10px",
                          fontFamily: FONT_MONO,
                          fontSize: 9,
                          color: T.faint,
                          whiteSpace: "nowrap",
                        }}
                      >
                        Σ {calcs[s.lunes]?.horasTotales ?? 0} h
                      </td>,
                    ];
                  })}
                </tr>
              </tbody>
            </table>
          </div>
        )}

        <AyudaContextualPie campoId={campoId} mes={mesActual} />
      </div>

      {anotEditar && planes[anotEditar.lunes] && (
        <AnotacionPopover
          bloque={codigos.get(anotEditar.bloqueId) ?? anotEditar.bloqueId}
          fecha={semanas.find((s) => s.lunes === anotEditar.lunes)!.dias[anotEditar.dia]}
          valor={
            planes[anotEditar.lunes].anotaciones[`${anotEditar.bloqueId}|${anotEditar.dia}`] ?? {
              color: null,
              nota: "",
            }
          }
          onGuardar={(a) => {
            setAnotacion(anotEditar.lunes, anotEditar.bloqueId, anotEditar.dia, a);
            setAnotEditar(null);
          }}
          onCerrar={() => setAnotEditar(null)}
        />
      )}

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
            void plan.copiarSemanaAnterior(menuSemana.lunes);
            setMenuSemana(null);
          }}
          onVaciar={() => {
            plan.vaciarSemana(menuSemana.lunes);
            setMenuSemana(null);
          }}
          onRepetir={(n) => {
            void plan.repetirAdelante(menuSemana.lunes, n);
            setMenuSemana(null);
          }}
          onExportar={() => {
            plan.exportarCsv(menuSemana.lunes);
            setMenuSemana(null);
          }}
          maxRepetir={4}
          onCerrar={() => setMenuSemana(null)}
        />
      )}

      {filaEditar && (
        <FilaEditarPopover
          bloque={codigos.get(filaEditar) ?? filaEditar}
          ficha={largoPorBloque.get(filaEditar) ?? null}
          horasNormales={bloques.find((b) => b.id === filaEditar)?.horasNormales ?? 2}
          nSemanas={semanas.length}
          onAplicar={(patron) => {
            plan.aplicarFila(filaEditar, patron);
            setFilaEditar(null);
          }}
          onGuardarRiegoLargo={(patch) => void guardarRiegoLargo(filaEditar, patch)}
          onCerrar={() => setFilaEditar(null)}
        />
      )}

      {programaDiarioFecha && (
        <ProgramaDiarioPopover
          campoId={campoId}
          campoNombre={campoNombre}
          fecha={programaDiarioFecha}
          bloques={bloques}
          sectores={sectores}
          bloquesPorSectorFecha={bloquesPorSectorFecha}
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
          boxShadow: "0 12px 30px rgba(19,42,33,0.18)",
          padding: "4px 0",
        }}
      >
        <button style={item} onClick={onCopiar}>
          copiar de la semana anterior
        </button>
        <button style={item} onClick={onExportar}>
          exportar a CSV
        </button>
        <div style={{ padding: "6px 12px 2px", fontFamily: FONT_MONO, fontSize: 9, color: T.muted }}>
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

/* ------------------------------------------------------ editar fila / columna */

type RiegoLargoInfo = {
  ultimo: string | null;
  proximo: string | null;
  diasParaProximo: number | null;
  frecuenciaDias: number;
} | null;

const CICLO_LARGO_DEFAULT = 15;

/**
 * Dos secciones independientes, cada una con su propio guardado — no
 * comparten botón: 1) riego largo (próximo / ciclo en días), guarda vía
 * `onGuardarRiegoLargo`, nunca toca horas; 2) programación de horas por
 * patrón, guarda vía `onAplicar`, nunca toca riego largo.
 */
function FilaEditarPopover({
  bloque,
  ficha,
  horasNormales,
  nSemanas,
  onAplicar,
  onGuardarRiegoLargo,
  onCerrar,
}: {
  bloque: string;
  ficha: RiegoLargoInfo;
  horasNormales: number;
  nSemanas: number;
  onAplicar: (patron: (dia: number) => number | null) => void;
  onGuardarRiegoLargo: (patch: RiegoLargoPatch) => void;
  onCerrar: () => void;
}) {
  const [horas, setHoras] = useState(horasNormales);
  const [modo, setModo] = useState<"frecuencia" | "dias">("frecuencia");
  const [cada, setCada] = useState(2);
  const [dias, setDias] = useState<boolean[]>([false, false, false, false, false, false, false]);
  const NOM = ["L", "M", "M", "J", "V", "S", "D"];

  const [proximoEdit, setProximoEdit] = useState(ficha?.proximo ?? "");
  useEffect(() => setProximoEdit(ficha?.proximo ?? ""), [ficha?.proximo]);
  const proximoCambio = proximoEdit !== (ficha?.proximo ?? "");

  const [frecuenciaEdit, setFrecuenciaEdit] = useState(ficha?.frecuenciaDias ?? CICLO_LARGO_DEFAULT);
  useEffect(() => setFrecuenciaEdit(ficha?.frecuenciaDias ?? CICLO_LARGO_DEFAULT), [ficha?.frecuenciaDias]);
  const frecuenciaCambio = frecuenciaEdit !== (ficha?.frecuenciaDias ?? CICLO_LARGO_DEFAULT);

  const largoCambio = proximoCambio || frecuenciaCambio;
  const puedeGuardarLargo = frecuenciaCambio || (proximoCambio && proximoEdit !== "");

  const guardarLargo = () => {
    const patch: RiegoLargoPatch = {};
    if (proximoCambio) patch.proximo = proximoEdit || null;
    if (frecuenciaCambio) patch.frecuenciaDias = frecuenciaEdit;
    onGuardarRiegoLargo(patch);
  };
  const deshacerLargo = () => {
    setProximoEdit(ficha?.proximo ?? "");
    setFrecuenciaEdit(ficha?.frecuenciaDias ?? CICLO_LARGO_DEFAULT);
  };

  const aplicar = () => {
    if (modo === "frecuencia") onAplicar((d) => (d % Math.max(1, cada) === 0 ? horas : null));
    else onAplicar((d) => (dias[d] ? horas : null));
  };

  return (
    <div onClick={onCerrar} style={overlay}>
      <div onClick={(e) => e.stopPropagation()} style={{ ...popoverCard, width: 300 }}>
        <header style={popoverHead}>
          <span style={{ fontFamily: FONT_MONO, fontSize: 12, color: T.ink }}>{bloque}</span>
          <button onClick={onCerrar} style={{ border: "none", background: "none", cursor: "pointer", color: T.muted }}>
            <X size={16} />
          </button>
        </header>

        {ficha && (
          <div style={{ padding: "8px 14px", borderBottom: `1px solid ${T.lineSoft}`, fontFamily: FONT_MONO, fontSize: 10.5, color: T.muted, display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ fontFamily: FONT_MONO, fontSize: 9, color: T.faint, letterSpacing: 0.4 }}>RIEGO LARGO</div>
            <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center" }}>
              {ficha.ultimo && <span>último {ficha.ultimo.slice(5)}</span>}
              <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                próximo
                <input
                  type="date"
                  value={proximoEdit}
                  onChange={(e) => setProximoEdit(e.target.value)}
                  style={{
                    fontFamily: FONT_MONO,
                    fontSize: 10.5,
                    color: (ficha.diasParaProximo ?? 1) < 0 ? T.alert : T.soil,
                    border: `1px solid ${T.line}`,
                    borderRadius: 3,
                    padding: "2px 4px",
                    background: T.bg,
                  }}
                />
                {!proximoCambio && ficha.diasParaProximo != null &&
                  (ficha.diasParaProximo < 0 ? `(vencido ${-ficha.diasParaProximo}d)` : `(en ${ficha.diasParaProximo}d)`)}
              </span>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              cada
              <input
                type="number"
                min={1}
                step={1}
                value={frecuenciaEdit}
                onChange={(e) => setFrecuenciaEdit(Math.max(1, Math.round(Number(e.target.value) || CICLO_LARGO_DEFAULT)))}
                style={{
                  width: 40,
                  fontFamily: FONT_MONO,
                  fontSize: 10.5,
                  color: T.ink,
                  border: `1px solid ${T.line}`,
                  borderRadius: 3,
                  padding: "2px 4px",
                  textAlign: "center",
                  background: T.bg,
                }}
              />
              días (default {CICLO_LARGO_DEFAULT})
            </div>
            {largoCambio && (
              <div style={{ display: "flex", gap: 10 }}>
                <button
                  onClick={guardarLargo}
                  disabled={!puedeGuardarLargo}
                  style={{
                    fontFamily: FONT_MONO,
                    fontSize: 10,
                    fontWeight: 600,
                    color: "#fff",
                    background: puedeGuardarLargo ? T.crop : T.faint,
                    border: "none",
                    borderRadius: 3,
                    padding: "3px 10px",
                    cursor: puedeGuardarLargo ? "pointer" : "not-allowed",
                  }}
                >
                  guardar riego largo
                </button>
                <button
                  onClick={deshacerLargo}
                  style={{ fontFamily: FONT_MONO, fontSize: 10, color: T.faint, background: "none", border: "none", cursor: "pointer" }}
                >
                  deshacer
                </button>
              </div>
            )}
          </div>
        )}

        <div style={{ padding: "12px 14px" }}>
          <div style={{ fontFamily: FONT_MONO, fontSize: 9, color: T.faint, letterSpacing: 0.4, marginBottom: 8 }}>
            PROGRAMACIÓN DE HORAS
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
            <span style={{ fontFamily: FONT_MONO, fontSize: 10, color: T.muted }}>HORAS</span>
            <input
              type="number"
              step={0.5}
              min={0}
              value={horas}
              onChange={(e) => setHoras(Math.max(0, Number(e.target.value.replace(",", "."))))}
              style={{
                width: 60,
                fontFamily: FONT_MONO,
                fontSize: 12,
                border: `1px solid ${T.line}`,
                borderRadius: 3,
                padding: "4px 6px",
                textAlign: "center",
              }}
            />
          </div>

          <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
            <button onClick={() => setModo("frecuencia")} style={segBtn(modo === "frecuencia")}>
              cada N días
            </button>
            <button onClick={() => setModo("dias")} style={segBtn(modo === "dias")}>
              días fijos
            </button>
          </div>

          {modo === "frecuencia" ? (
            <div style={{ display: "flex", gap: 5 }}>
              {[1, 2, 3, 4].map((n) => (
                <button
                  key={n}
                  onClick={() => setCada(n)}
                  style={{
                    flex: 1,
                    fontFamily: FONT_MONO,
                    fontSize: 12,
                    color: cada === n ? "#fff" : T.inkSoft,
                    background: cada === n ? T.crop : T.bg,
                    border: `1px solid ${cada === n ? T.crop : T.line}`,
                    borderRadius: 3,
                    padding: "6px 0",
                    cursor: "pointer",
                  }}
                >
                  {n}d
                </button>
              ))}
            </div>
          ) : (
            <div style={{ display: "flex", gap: 4 }}>
              {NOM.map((n, d) => (
                <button
                  key={d}
                  onClick={() => setDias((prev) => prev.map((x, i) => (i === d ? !x : x)))}
                  style={{
                    flex: 1,
                    fontFamily: FONT_MONO,
                    fontSize: 11,
                    color: dias[d] ? "#fff" : T.inkSoft,
                    background: dias[d] ? T.crop : T.bg,
                    border: `1px solid ${dias[d] ? T.crop : T.line}`,
                    borderRadius: 3,
                    padding: "6px 0",
                    cursor: "pointer",
                  }}
                >
                  {n}
                </button>
              ))}
            </div>
          )}

          <p style={{ fontFamily: FONT_SANS, fontSize: 10.5, color: T.faint, margin: "10px 0 0" }}>
            Se aplica a este bloque en las {nSemanas === 1 ? "semana visible" : `${nSemanas} semanas visibles`}. No pisa riegos ya registrados.
          </p>
        </div>

        <footer style={{ ...popoverFoot, justifyContent: "space-between" }}>
          <button
            onClick={() => onAplicar(() => null)}
            style={{ fontFamily: FONT_MONO, fontSize: 10.5, color: T.faint, background: "none", border: "none", cursor: "pointer" }}
          >
            vaciar fila
          </button>
          <button
            onClick={aplicar}
            style={{
              fontFamily: FONT_MONO,
              fontSize: 11,
              fontWeight: 600,
              color: "#fff",
              background: T.crop,
              border: "none",
              borderRadius: 3,
              padding: "6px 14px",
              cursor: "pointer",
            }}
          >
            aplicar
          </button>
        </footer>
      </div>
    </div>
  );
}


function segBtn(activo: boolean): React.CSSProperties {
  return {
    flex: 1,
    fontFamily: FONT_MONO,
    fontSize: 10.5,
    color: activo ? T.crop : T.inkSoft,
    background: activo ? T.cropSoft : T.bg,
    border: `1px solid ${activo ? T.crop : T.line}`,
    borderRadius: 3,
    padding: "6px 4px",
    cursor: "pointer",
  };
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
}: {
  onClick: () => void;
  children: React.ReactNode;
  activo?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        fontFamily: FONT_MONO,
        fontSize: 11,
        fontWeight: 500,
        letterSpacing: 0.2,
        color: activo ? T.crop : T.inkSoft,
        background: activo ? T.cropSoft : T.surface,
        border: `1px solid ${activo ? T.crop : T.line}`,
        borderRadius: 3,
        padding: "5px 10px",
        cursor: "pointer",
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
            padding: "4px 12px",
          }}
        >
          <span style={{ fontFamily: FONT_MONO, fontSize: 10.5, fontWeight: 600, letterSpacing: 0.8, color: T.inkSoft }}>
            SECTOR {sector}
          </span>
        </td>
      </tr>
      {children}
    </>
  );
}

function AutoPopover({
  modo,
  setModo,
  frecuenciaDias,
  setFrecuenciaDias,
  rango,
  setRango,
  sectores,
  bloquesSel,
  setBloquesSel,
  onGenerar,
  onVaciarRango,
  generando,
  error,
  onCerrar,
}: {
  modo: ModoAuto;
  setModo: (m: ModoAuto) => void;
  frecuenciaDias: number;
  setFrecuenciaDias: (n: number) => void;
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
      <div onClick={onCerrar} style={{ position: "fixed", inset: 0, zIndex: 20 }} />
      <div
        style={{
          position: "absolute",
          top: "calc(100% + 6px)",
          right: 0,
          zIndex: 21,
          width: esFrec ? 340 : 264,
          background: T.surface,
          border: `1px solid ${T.line}`,
          borderRadius: 5,
          boxShadow: "0 12px 34px rgba(19,42,33,0.18)",
          padding: 12,
        }}
      >
        <div style={rotulo}>MODO</div>
        <div style={{ display: "flex", gap: 6, marginBottom: 10 }}>
          <OpcionModo activo={!esFrec} onClick={() => setModo("historico")}>
            histórico ETo
          </OpcionModo>
          <OpcionModo activo={esFrec} onClick={() => setModo("frecuencia")}>
            frecuencia fija
          </OpcionModo>
        </div>

        {esFrec ? (
          <>
            <div style={rotulo}>CADA</div>
            <div style={{ display: "flex", gap: 5, marginBottom: 10 }}>
              {[1, 2, 3, 4].map((n) => (
                <button
                  key={n}
                  onClick={() => setFrecuenciaDias(n)}
                  style={{
                    flex: 1,
                    fontFamily: FONT_MONO,
                    fontSize: 12,
                    color: frecuenciaDias === n ? "#fff" : T.inkSoft,
                    background: frecuenciaDias === n ? T.crop : T.bg,
                    border: `1px solid ${frecuenciaDias === n ? T.crop : T.line}`,
                    borderRadius: 3,
                    padding: "6px 0",
                    cursor: "pointer",
                  }}
                >
                  {n}d
                </button>
              ))}
            </div>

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
              <span>BLOQUES · {nSel} de {total}</span>
              <span style={{ display: "flex", gap: 10 }}>
                <button
                  onClick={() => setBloquesSel(new Set())}
                  style={{ fontFamily: FONT_MONO, fontSize: 9.5, color: T.water, background: "none", border: "none", cursor: "pointer" }}
                >
                  todos
                </button>
                <button
                  onClick={() => setConfirmarVaciar(true)}
                  title="borra lo planificado (no lo ya registrado) en el rango y bloques de arriba"
                  style={{ fontFamily: FONT_MONO, fontSize: 9.5, color: T.alert, background: "none", border: "none", cursor: "pointer" }}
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
                  fontSize: 10.5,
                  color: T.ink,
                }}
              >
                ¿Eliminar todo lo planificado del {rango.desde.slice(5)} al {rango.hasta.slice(5)} para
                {bloquesSel.size ? ` ${bloquesSel.size} bloque${bloquesSel.size === 1 ? "" : "s"}` : " todos los bloques"}?
                No pisa riegos ya registrados, pero esto no se puede deshacer.
                <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
                  <button
                    onClick={() => setConfirmarVaciar(false)}
                    style={{ fontFamily: FONT_MONO, fontSize: 10, color: T.faint, background: "none", border: "none", cursor: "pointer" }}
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
                      fontSize: 10,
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
            <div style={{ maxHeight: 168, overflowY: "auto", border: `1px solid ${T.lineSoft}`, borderRadius: 3, padding: "4px 6px", marginBottom: 10 }}>
              {sectores.map((g) => {
                const todos = g.bloques.every((b) => activo(b.id));
                return (
                  <div key={g.sector} style={{ marginBottom: 3 }}>
                    <button
                      onClick={() => toggleSector(g)}
                      style={{
                        fontFamily: FONT_MONO,
                        fontSize: 9.5,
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
                            fontSize: 10,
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
          </>
        ) : (
          <p style={{ fontFamily: FONT_SANS, fontSize: 11, color: T.muted, margin: "0 0 12px" }}>
            Reparte los riegos según la demanda de ETo del mes y el % de reposición de la zona, en las
            semanas visibles.
          </p>
        )}

        <p style={{ fontFamily: FONT_SANS, fontSize: 10.5, color: T.faint, margin: "0 0 10px" }}>
          Conserva los riegos ya registrados; si hay celdas escritas a mano, pregunta antes de
          reemplazarlas.
        </p>

        {error && (
          <p style={{ fontFamily: FONT_SANS, fontSize: 10.5, color: T.alert, margin: "0 0 10px" }}>{error}</p>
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
        fontSize: 10.5,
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

function AnotacionPopover({
  bloque,
  fecha,
  valor,
  onGuardar,
  onCerrar,
}: {
  bloque: string;
  fecha: string;
  valor: AnotacionCelda;
  onGuardar: (a: AnotacionCelda) => void;
  onCerrar: () => void;
}) {
  const [color, setColor] = useState<ColorCelda | null>(valor.color);
  const [nota, setNota] = useState(valor.nota);
  const { dia, num } = etiquetaDiaCorta(fecha);

  return (
    <div onClick={onCerrar} style={overlay}>
      <div onClick={(e) => e.stopPropagation()} style={{ ...popoverCard, width: 280 }}>
        <header style={popoverHead}>
          <span style={{ fontFamily: FONT_MONO, fontSize: 12, color: T.ink }}>
            {bloque} · {dia} {num}
          </span>
          <button onClick={onCerrar} style={{ border: "none", background: "none", cursor: "pointer", color: T.muted }}>
            <X size={16} />
          </button>
        </header>

        <div style={{ padding: "12px 14px" }}>
          <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
            {COLORES_CELDA.map((c) => (
              <button
                key={c}
                onClick={() => setColor((prev) => (prev === c ? null : c))}
                title={c}
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 999,
                  background: COLOR_CELDA[c].bg,
                  border: `2px solid ${color === c ? COLOR_CELDA[c].borde : "transparent"}`,
                  boxShadow: `inset 0 0 0 1px ${COLOR_CELDA[c].borde}`,
                  cursor: "pointer",
                }}
              />
            ))}
          </div>
          <textarea
            value={nota}
            onChange={(e) => setNota(e.target.value)}
            placeholder="nota (aparece al pasar el cursor)"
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
              padding: "7px 8px",
              boxSizing: "border-box",
            }}
          />
        </div>

        <footer style={{ ...popoverFoot, justifyContent: "space-between" }}>
          <button
            onClick={() => onGuardar({ color: null, nota: "" })}
            style={{ fontFamily: FONT_MONO, fontSize: 10.5, color: T.faint, background: "none", border: "none", cursor: "pointer" }}
          >
            limpiar
          </button>
          <button
            onClick={() => onGuardar({ color, nota })}
            style={{
              fontFamily: FONT_MONO,
              fontSize: 11,
              fontWeight: 600,
              color: "#fff",
              background: T.crop,
              border: "none",
              borderRadius: 3,
              padding: "6px 14px",
              cursor: "pointer",
            }}
          >
            listo
          </button>
        </footer>
      </div>
    </div>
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
    <div style={{ display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))" }}>
      {items.map((it) => (
        <div key={it.zona} style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 4, padding: "10px 13px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
            <span style={{ fontFamily: FONT_MONO, fontSize: 10, fontWeight: 600, letterSpacing: 0.6, color: T.inkSoft }}>
              {it.zona} · {NOM_MES[mes - 1].toUpperCase()}
            </span>
            {soloLectura ? null : editar === it.zona ? (
              <button
                onClick={() => guardar(it)}
                style={{ fontFamily: FONT_MONO, fontSize: 10, color: T.crop, background: "none", border: "none", cursor: "pointer" }}
              >
                guardar
              </button>
            ) : (
              <button
                onClick={() => {
                  setEditar(it.zona);
                  setBorrador(it.texto);
                }}
                style={{ fontFamily: FONT_MONO, fontSize: 10, color: T.water, background: "none", border: "none", cursor: "pointer" }}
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
  value,
  onChange,
  r,
  c,
  step,
  placeholder,
  emphasize,
  origen,
}: {
  value: number | null;
  onChange: (n: number | null) => void;
  r: number;
  c: number;
  step: number;
  placeholder?: string;
  emphasize?: boolean;
  origen?: OrigenCelda | null;
}) {
  const { soloLectura } = useCampo();
  return (
    <input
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
        width: "100%",
        border: "none",
        outline: "none",
        background: "transparent",
        textAlign: "center",
        fontFamily: FONT_MONO,
        fontSize: 12,
        fontWeight: emphasize ? 600 : 400,
        fontStyle: origen === "auto" ? "italic" : "normal",
        color: value == null ? T.faint : origen === "auto" ? T.inkSoft : emphasize ? T.water : T.ink,
        padding: "6px 2px",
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
  maxHeight: "calc(100vh - 210px)",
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
  fontSize: 10,
  letterSpacing: 0.5,
  color: T.muted,
  marginBottom: 6,
};
const inputFecha: React.CSSProperties = {
  flex: 1,
  fontFamily: FONT_MONO,
  fontSize: 10.5,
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
  background: "rgba(19,42,33,0.35)",
  display: "grid",
  placeItems: "center",
  zIndex: 40,
  padding: 20,
};
const popoverCard: React.CSSProperties = {
  background: T.surface,
  border: `1px solid ${T.line}`,
  borderRadius: 6,
  boxShadow: "0 20px 50px rgba(19,42,33,0.25)",
  overflow: "hidden",
};
const popoverHead: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  padding: "10px 14px",
  borderBottom: `1px solid ${T.lineSoft}`,
};
const popoverFoot: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  padding: "10px 14px",
  borderTop: `1px solid ${T.lineSoft}`,
};
const thBase: React.CSSProperties = {
  fontFamily: FONT_MONO,
  fontSize: 10,
  fontWeight: 500,
  letterSpacing: 0.4,
  textTransform: "uppercase",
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
  fontSize: 11,
  textAlign: "center",
  padding: 0,
  background: T.surface,
};
const tdBloque: React.CSSProperties = {
  padding: "0 10px",
  borderBottom: `1px solid ${T.lineSoft}`,
  whiteSpace: "nowrap",
};
const tdCell: React.CSSProperties = {
  padding: 0,
  borderBottom: `1px solid ${T.lineSoft}`,
};
