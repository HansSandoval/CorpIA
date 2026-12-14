/**
 * Estado de los planes de las semanas visibles: carga, guardado (debounce +
 * flush, en orden y con versión: ver `@/lib/colaGuardado`), edición de celdas y
 * deshacer (Ctrl+Z o el botón). Ver PLANIFICACION_DISEÑO.md
 * §4.1 (forma del plan) y §7 (Ctrl+Z deshace en la última semana editada).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, SIN_GUARDAR } from "@/api";
import type { AnotacionCelda, Bloque, OrigenCelda, PlanSemana } from "@/api";
import { canonico, ColaGuardado } from "@/lib/colaGuardado";
import { useAsync } from "@/lib/useAsync";
import { useReintentos } from "@/lib/useReintentos";
import { useCampo } from "@/context/CampoProvider";
import { etiquetaDiaCorta, moverSemana, semanaDe, type Semana } from "@/lib/semana";
import { aInput, nulos } from "../planUtils";

/**
 * Escapa una celda para CSV — comillas si trae el separador `;`, comillas o
 * salto de línea, y antepone `'` si empieza con `=+-@` (inyección de
 * fórmulas al abrir en Excel/Sheets).
 */
function celdaCsv(v: string): string {
  const val = /^[=+\-@]/.test(v) ? `'${v}` : v;
  return /[;"\n]/.test(val) ? `"${val.replace(/"/g, '""')}"` : val;
}

const MENSAJE_ERROR = "No se pudo guardar. Tus cambios siguen en pantalla y se reintentan solos.";

const numeroSemana = (lunes: string) => semanaDe(lunes).numero;

/** Sin nada guardado también es una versión: si otro la crea primero, el guardado choca en vez de pisarla. */
const versionDe = (p: PlanSemana): string | undefined => p.actualizadoEn ?? (p.guardado ? undefined : SIN_GUARDAR);

export function usePlanesSemana(campoId: string, semanas: Semana[], bloques: Bloque[]) {
  const clavesSemanas = semanas.map((s) => s.lunes).join(",");
  // Sin permiso de edición (auditor, admin de otro campo) nada se modifica ni
  // se guarda; el backend igual lo rechazaría con 403.
  const { soloLectura } = useCampo();

  const [planes, setPlanes] = useState<Record<string, PlanSemana>>({});
  const planesRef = useRef(planes);
  planesRef.current = planes;

  // Cambios que el servidor no confirmó: se conservan en pantalla, se avisa y se reintentan.
  const [errorGuardado, setErrorGuardado] = useState<string | null>(null);
  /** Semanas en que otra persona guardó antes: se cargó su versión y hay que avisarlo. */
  const [aviso, setAviso] = useState<string | null>(null);
  /** La última acción grande (vaciar, copiar, repetir), para ofrecer deshacerla. */
  const [accion, setAccion] = useState<{ texto: string; antes: PlanSemana[] } | null>(null);
  const timers = useRef<Map<string, number>>(new Map());
  const historia = useRef<Record<string, PlanSemana[]>>({});
  const ultimaEdicion = useRef<{ lunes: string; t: number }>({ lunes: "", t: 0 });
  const cola = useMemo(
    () =>
      new ColaGuardado<PlanSemana>({
        enviar: async (lunes, p, version) => {
          const g = await api.guardarPlan(campoId, { ...aInput(p), siVersion: version });
          setPlanes((cur) => (cur[lunes] ? { ...cur, [lunes]: { ...cur[lunes], guardado: g.guardado } } : cur));
          return g.actualizadoEn;
        },
        leer: async (lunes) => {
          const dato = await api.planSemana(campoId, lunes);
          return { dato, version: versionDe(dato) };
        },
        igual: (a, b) => canonico(aInput(a)) === canonico(aInput(b)),
        alGuardar: () => {
          if (!cola.hayPendientes()) setErrorGuardado(null);
        },
        alChocar: (lunes, p) => {
          // Los pasos de deshacer son de antes del cambio ajeno: volver a uno lo borraría.
          window.clearTimeout(timers.current.get(lunes));
          timers.current.delete(lunes);
          delete historia.current[lunes];
          setAccion(null);
          setPlanes((cur) => (cur[lunes] ? { ...cur, [lunes]: p } : cur));
          setAviso(`Otra persona cambió la semana ${numeroSemana(lunes)} mientras la editabas. Se cargó lo que guardó: revisa y repite tu último cambio.`);
          if (!cola.hayPendientes()) setErrorGuardado(null);
        },
        alFallar: () => setErrorGuardado(MENSAJE_ERROR),
      }),
    [campoId],
  );

  // `intento` permite volver a pedir las semanas si la carga falló (antes quedaba en «Cargando…» para siempre).
  const [intento, setIntento] = useState(0);
  const planesQ = useAsync(
    () => Promise.all(semanas.map((s) => api.planSemana(campoId, s.lunes))),
    [campoId, clavesSemanas, intento],
  );
  useEffect(() => {
    if (!planesQ.data) return;
    setPlanes(
      cola.leidas(
        planesQ.data.map((p) => ({ clave: p.lunes, dato: p, version: versionDe(p) })),
        (lunes) => timers.current.has(lunes),
      ),
    );
  }, [planesQ.data, cola]);

  // ---- guardado por semana (debounce + flush) ----
  /** Guarda una semana. Si falla, queda pendiente y se avisa; nunca se descarta en silencio. */
  const persistir = useCallback(
    async (lunes: string, plan?: PlanSemana) => {
      const p = plan ?? planesRef.current[lunes];
      if (!p || soloLectura) return;
      await cola.guardar(lunes, p);
    },
    [cola, soloLectura],
  );

  /** Guarda ya lo que esté sin guardar de esa semana. Si no hay cambios no escribe nada. */
  const guardarAhora = useCallback(
    async (lunes: string) => {
      if (!timers.current.has(lunes) && !cola.sucia(lunes)) return;
      window.clearTimeout(timers.current.get(lunes));
      timers.current.delete(lunes);
      await persistir(lunes);
    },
    [cola, persistir],
  );

  // ---- deshacer (Ctrl+Z) ----
  const actualizar = useCallback(
    (lunes: string, mut: (p: PlanSemana) => PlanSemana) => {
      if (soloLectura) return;
      setAccion(null);
      setAviso(null);
      setPlanes((cur) => {
        const p = cur[lunes];
        if (!p) return cur;
        // snapshot para deshacer (no en cada tecla: solo si pasaron > 500 ms)
        const ahora = Date.now();
        if (!(ultimaEdicion.current.lunes === lunes && ahora - ultimaEdicion.current.t < 500)) {
          historia.current[lunes] = [...(historia.current[lunes] ?? []), p].slice(-40);
        }
        ultimaEdicion.current = { lunes, t: ahora };
        const next = mut(p);
        window.clearTimeout(timers.current.get(lunes));
        timers.current.set(
          lunes,
          window.setTimeout(() => {
            timers.current.delete(lunes);
            void persistir(lunes, next);
          }, 500),
        );
        return { ...cur, [lunes]: next };
      });
    },
    [persistir, soloLectura],
  );

  const deshacer = useCallback(
    (lunes: string) => {
      const stack = historia.current[lunes];
      if (!stack?.length || soloLectura) return;
      const prev = stack[stack.length - 1];
      historia.current[lunes] = stack.slice(0, -1);
      // Si había un guardado con debounce pendiente (edición a <500ms de
      // este Ctrl+Z), cancelarlo — si no, llega después y pisa el deshecho
      // con el valor de antes de deshacer.
      window.clearTimeout(timers.current.get(lunes));
      timers.current.delete(lunes);
      setAccion(null);
      setPlanes((cur) => ({ ...cur, [lunes]: prev }));
      void persistir(lunes, prev);
    },
    [persistir, soloLectura],
  );

  const reintentar = useCallback(() => void cola.reintentar(), [cola]);

  useReintentos(cola, () => timers.current.size > 0);

  const deshacerAccion = () => {
    if (!accion) return;
    setAccion(null);
    for (const p of accion.antes) {
      window.clearTimeout(timers.current.get(p.lunes));
      timers.current.delete(p.lunes);
      const pasos = historia.current[p.lunes];
      if (pasos?.[pasos.length - 1] === p) historia.current[p.lunes] = pasos.slice(0, -1);
      setPlanes((cur) => (cur[p.lunes] ? { ...cur, [p.lunes]: p } : cur));
      void persistir(p.lunes, p);
    }
  };

  /** Ctrl+Z y el botón: la acción grande recién hecha o, si no hay, el último cambio. Null si no hay nada. */
  const deshacerUltimo = accion
    ? deshacerAccion
    : historia.current[ultimaEdicion.current.lunes]?.length
      ? () => deshacer(ultimaEdicion.current.lunes)
      : null;
  const deshacerUltimoRef = useRef(deshacerUltimo);
  deshacerUltimoRef.current = deshacerUltimo;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && deshacerUltimoRef.current) {
        e.preventDefault();
        deshacerUltimoRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const setHora = (lunes: string, bloqueId: string, dia: number, val: number | null) =>
    actualizar(lunes, (p) => ({
      ...p,
      horas: {
        ...p.horas,
        [bloqueId]: (p.horas[bloqueId] ?? nulos()).map((h, i) => (i === dia ? val : h)),
      },
      origen: {
        ...p.origen,
        [bloqueId]: (p.origen[bloqueId] ?? nulos<OrigenCelda | null>()).map((o, i) =>
          i === dia ? ("manual" as OrigenCelda) : o,
        ),
      },
    }));

  const setClima = (lunes: string, campo: "et0" | "et0Real" | "lluvia", dia: number, val: number | null) =>
    actualizar(lunes, (p) => ({ ...p, [campo]: p[campo].map((v, i) => (i === dia ? val : v)) }));

  /** Horas de turno manual disponibles por sector×día — ver `CapacidadTurnosModal`. */
  const setHorasDisponibles = (lunes: string, sector: string, dia: number, val: number | null) =>
    actualizar(lunes, (p) => ({
      ...p,
      horasDisponiblesPorSector: {
        ...p.horasDisponiblesPorSector,
        [sector]: (p.horasDisponiblesPorSector[sector] ?? nulos()).map((h, i) => (i === dia ? val : h)),
      },
    }));

  const setAnotacion = (lunes: string, bloqueId: string, dia: number, a: AnotacionCelda) =>
    actualizar(lunes, (p) => {
      const anot = { ...p.anotaciones };
      const key = `${bloqueId}|${dia}`;
      if (!a.color && !a.nota.trim()) delete anot[key];
      else anot[key] = a;
      return { ...p, anotaciones: anot };
    });

  // --- acciones de semana: cambian mucho de una vez, así que siempre se ofrece deshacerlas ---
  /** Deja listo el aviso con «deshacer». `antes`: cómo estaba cada semana que se va a cambiar. */
  const ofrecerDeshacer = (texto: string, antes: (PlanSemana | undefined)[]) =>
    setAccion({ texto, antes: antes.filter((p): p is PlanSemana => !!p) });

  const vaciarSemana = (lunes: string) => {
    const antes = planesRef.current[lunes];
    actualizar(lunes, (p) => ({
      ...p,
      horas: Object.fromEntries(bloques.map((b) => [b.id, nulos()])),
      origen: Object.fromEntries(bloques.map((b) => [b.id, nulos<OrigenCelda | null>()])),
      riegoLargoDia: {},
      anotaciones: {},
    }));
    ofrecerDeshacer(`Semana ${numeroSemana(lunes)} vaciada`, [antes]);
  };

  const copiarSemanaAnterior = async (lunes: string) => {
    const previa = moverSemana(semanaDe(lunes), -1).lunes;
    let p: PlanSemana;
    try {
      p = planesRef.current[previa] ?? (await api.planSemana(campoId, previa));
    } catch {
      setAviso(`No se pudo leer la semana ${numeroSemana(previa)}: no se copió nada. Inténtalo de nuevo.`);
      return;
    }
    const antes = planesRef.current[lunes];
    actualizar(lunes, (cur) => ({
      ...cur,
      horas: Object.fromEntries(bloques.map((b) => [b.id, [...(p.horas[b.id] ?? nulos())]])),
      origen: Object.fromEntries(
        bloques.map((b) => [b.id, (p.origen[b.id] ?? nulos<OrigenCelda | null>()).map((o) => (o === "auto" ? "manual" : o))]),
      ),
      config: p.config,
    }));
    ofrecerDeshacer(`Semana ${numeroSemana(previa)} copiada en la ${numeroSemana(lunes)}`, [antes]);
  };

  const repetirAdelante = async (lunes: string, n: number) => {
    const origen = planesRef.current[lunes];
    if (!origen || soloLectura) return;
    const destinos = Array.from({ length: n }, (_, i) => moverSemana(semanaDe(lunes), i + 1).lunes);
    let antes: PlanSemana[];
    try {
      // Se leen todas antes de tocar ninguna: si una falla, no queda a medias.
      await Promise.all(destinos.map(guardarAhora));
      antes = await Promise.all(destinos.map((d) => api.planSemana(campoId, d)));
    } catch {
      setAviso("No se pudieron leer las semanas siguientes: no se repitió nada. Inténtalo de nuevo.");
      return;
    }
    setAviso(null);
    for (const d of antes) {
      const p: PlanSemana = {
        ...d,
        horas: Object.fromEntries(bloques.map((b) => [b.id, [...(origen.horas[b.id] ?? nulos())]])),
        origen: Object.fromEntries(
          bloques.map((b) => [b.id, (origen.origen[b.id] ?? nulos<OrigenCelda | null>()).map((o) => (o === "auto" ? "manual" : o))]),
        ),
        riegoLargoDia: {},
        config: origen.config,
        anotaciones: {},
        // Capacidad de turnos no se repite con el riego — es dato propio de
        // cada semana; se deja tal cual estaba en el destino.
      };
      cola.cargada(d.lunes, versionDe(d));
      setPlanes((cur) => (cur[d.lunes] ? { ...cur, [d.lunes]: p } : cur));
      void persistir(d.lunes, p);
    }
    const [a, b] = [numeroSemana(destinos[0]), numeroSemana(destinos[n - 1])];
    ofrecerDeshacer(`Semana ${numeroSemana(lunes)} repetida en ${n === 1 ? `la ${a}` : `las semanas ${a} a ${b}`}`, antes);
  };

  const exportarCsv = (lunes: string) => {
    const p = planesRef.current[lunes];
    if (!p) return;
    const dias = semanaDe(lunes).dias;
    const enc = ["Bloque", ...dias.map((d) => etiquetaDiaCorta(d).dia + " " + etiquetaDiaCorta(d).num)];
    const filas = bloques.map((b) => [
      b.codigo,
      ...(p.horas[b.id] ?? nulos()).map((h) => (h == null ? "" : String(h))),
    ]);
    const csv = [enc, ...filas].map((r) => r.map(celdaCsv).join(";")).join("\n");
    const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `plan_${campoId}_${lunes}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // --- edición por fila / columna ---
  // No pisan riegos ya registrados. No cierran ningún popover — eso lo decide
  // quien llama (ver `GrillaSemanas`).
  const aplicarFila = (bloqueId: string, patron: (dia: number) => number | null) => {
    for (const s of semanas) {
      actualizar(s.lunes, (p) => {
        const prev = p.horas[bloqueId] ?? nulos();
        const prevO = p.origen[bloqueId] ?? nulos<OrigenCelda | null>();
        const h: (number | null)[] = [];
        const o: (OrigenCelda | null)[] = [];
        for (let d = 0; d < 7; d++) {
          // no pisar riegos reales registrados
          if (prevO[d] == null && prev[d] != null) {
            h[d] = prev[d];
            o[d] = null;
          } else {
            const v = patron(d);
            h[d] = v;
            o[d] = v == null ? null : "manual";
          }
        }
        return { ...p, horas: { ...p.horas, [bloqueId]: h }, origen: { ...p.origen, [bloqueId]: o } };
      });
    }
  };

  const errorCarga = planesQ.error ? "No se pudieron cargar las semanas." : null;
  const cargando = !errorCarga && (semanas.some((s) => !planes[s.lunes]) || planesQ.loading);
  const recargar = () => setIntento((i) => i + 1);

  return {
    planes,
    setPlanes,
    planesRef,
    cargando,
    errorCarga,
    recargar,
    guardarAhora,
    errorGuardado,
    aviso,
    cerrarAviso: () => setAviso(null),
    reintentar,
    actualizar,
    deshacerUltimo,
    accion: accion && { texto: accion.texto, deshacer: deshacerAccion, cerrar: () => setAccion(null) },
    ofrecerDeshacer,
    setHora,
    setClima,
    setHorasDisponibles,
    setAnotacion,
    vaciarSemana,
    copiarSemanaAnterior,
    repetirAdelante,
    exportarCsv,
    aplicarFila,
  };
}

export type UsePlanesSemanaResult = ReturnType<typeof usePlanesSemana>;
