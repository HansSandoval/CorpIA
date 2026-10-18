/**
 * Estado de los planes de las semanas visibles: carga, guardado (debounce +
 * flush), edición de celdas y deshacer (Ctrl+Z). Ver PLANIFICACION_DISEÑO.md
 * §4.1 (forma del plan) y §7 (Ctrl+Z deshace en la última semana editada).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "@/api";
import type { AnotacionCelda, Bloque, OrigenCelda, PlanSemana, PlanSemanaInput } from "@/api";
import { useAsync } from "@/lib/useAsync";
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
  const pendientes = useRef<Set<string>>(new Set());
  const MENSAJE_ERROR = 'No se pudo guardar. Tus cambios siguen en pantalla y se reintentan solos.';

  // `intento` permite volver a pedir las semanas si la carga falló (antes quedaba en «Cargando…» para siempre).
  const [intento, setIntento] = useState(0);
  const planesQ = useAsync(
    () => Promise.all(semanas.map((s) => api.planSemana(campoId, s.lunes))),
    [campoId, clavesSemanas, intento],
  );
  useEffect(() => {
    if (!planesQ.data) return;
    setPlanes(Object.fromEntries(planesQ.data.map((p) => [p.lunes, p])));
  }, [planesQ.data]);

  // ---- guardado por semana (debounce + flush) ----
  const timers = useRef<Map<string, number>>(new Map());
  /** Guarda una semana. Si falla, queda pendiente y se avisa; nunca se descarta en silencio. */
  const persistir = useCallback(
    async (lunes: string, plan?: PlanSemana) => {
      const p = plan ?? planesRef.current[lunes];
      if (!p || soloLectura) return;
      try {
        const g = await api.guardarPlan(campoId, aInput(p));
        pendientes.current.delete(lunes);
        if (pendientes.current.size === 0) setErrorGuardado(null);
        setPlanes((cur) => (cur[lunes] ? { ...cur, [lunes]: { ...cur[lunes], guardado: g.guardado } } : cur));
      } catch {
        pendientes.current.add(lunes);
        setErrorGuardado(MENSAJE_ERROR);
      }
    },
    [campoId, soloLectura],
  );

  const guardarAhora = useCallback(
    async (lunes: string) => {
      window.clearTimeout(timers.current.get(lunes));
      await persistir(lunes);
    },
    [persistir],
  );

  // ---- deshacer (Ctrl+Z) ----
  const historia = useRef<Record<string, PlanSemana[]>>({});
  const ultimaEdicion = useRef<{ lunes: string; t: number }>({ lunes: "", t: 0 });

  const actualizar = useCallback(
    (lunes: string, mut: (p: PlanSemana) => PlanSemana) => {
      if (soloLectura) return;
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
          window.setTimeout(() => void persistir(lunes, next), 500),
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
      setPlanes((cur) => ({ ...cur, [lunes]: prev }));
      void persistir(lunes, prev);
    },
    [persistir, soloLectura],
  );

  const reintentar = useCallback(() => {
    for (const lunes of [...pendientes.current]) void persistir(lunes);
  }, [persistir]);

  useEffect(() => {
    const cada15s = window.setInterval(() => {
      if (pendientes.current.size > 0) reintentar();
    }, 15_000);
    const alVolverLaRed = () => reintentar();
    const antesDeSalir = (e: BeforeUnloadEvent) => {
      if (pendientes.current.size > 0) e.preventDefault();
    };
    window.addEventListener('online', alVolverLaRed);
    window.addEventListener('beforeunload', antesDeSalir);
    return () => {
      window.clearInterval(cada15s);
      window.removeEventListener('online', alVolverLaRed);
      window.removeEventListener('beforeunload', antesDeSalir);
    };
  }, [reintentar]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        const lunes = ultimaEdicion.current.lunes;
        if (lunes && historia.current[lunes]?.length) {
          e.preventDefault();
          deshacer(lunes);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [deshacer]);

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

  // --- acciones de semana ---
  const vaciarSemana = (lunes: string) =>
    actualizar(lunes, (p) => ({
      ...p,
      horas: Object.fromEntries(bloques.map((b) => [b.id, nulos()])),
      origen: Object.fromEntries(bloques.map((b) => [b.id, nulos<OrigenCelda | null>()])),
      riegoLargoDia: {},
      anotaciones: {},
    }));

  const copiarSemanaAnterior = async (lunes: string) => {
    const previa = moverSemana(semanaDe(lunes), -1).lunes;
    const p = planesRef.current[previa] ?? (await api.planSemana(campoId, previa));
    actualizar(lunes, (cur) => ({
      ...cur,
      horas: Object.fromEntries(bloques.map((b) => [b.id, [...(p.horas[b.id] ?? nulos())]])),
      origen: Object.fromEntries(
        bloques.map((b) => [b.id, (p.origen[b.id] ?? nulos<OrigenCelda | null>()).map((o) => (o === "auto" ? "manual" : o))]),
      ),
      config: p.config,
    }));
  };

  const repetirAdelante = async (lunes: string, n: number) => {
    const origen = planesRef.current[lunes];
    if (!origen || soloLectura) return;
    for (let i = 1; i <= n; i++) {
      const destino = moverSemana(semanaDe(lunes), i).lunes;
      const datosDestino = await api.planSemana(campoId, destino);
      const input: PlanSemanaInput = {
        lunes: destino,
        et0: datosDestino.et0,
        et0Real: datosDestino.et0Real,
        lluvia: datosDestino.lluvia,
        horas: Object.fromEntries(bloques.map((b) => [b.id, [...(origen.horas[b.id] ?? nulos())]])),
        origen: Object.fromEntries(
          bloques.map((b) => [b.id, (origen.origen[b.id] ?? nulos<OrigenCelda | null>()).map((o) => (o === "auto" ? "manual" : o))]),
        ),
        riegoLargoDia: {},
        config: origen.config,
        anotaciones: {},
        // Capacidad de turnos no se repite con el riego — es dato propio de
        // cada semana; se deja tal cual estaba en el destino.
        horasDisponiblesPorSector: datosDestino.horasDisponiblesPorSector,
      };
      try {
        const g = await api.guardarPlan(campoId, input);
        pendientes.current.delete(destino);
        if (pendientes.current.size === 0) setErrorGuardado(null);
        setPlanes((cur) => (cur[destino] ? { ...cur, [destino]: g } : cur));
      } catch {
        pendientes.current.add(destino);
        setErrorGuardado(MENSAJE_ERROR);
      }
    }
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
    reintentar,
    actualizar,
    deshacer,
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
