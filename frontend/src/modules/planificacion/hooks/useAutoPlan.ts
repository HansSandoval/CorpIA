/**
 * Config y generación del plan automático (histórico ETo / frecuencia fija / riegos por semana).
 * Ver PLANIFICACION_DISEÑO.md §5 (motor) y §Q8 (confirma antes de pisar lo
 * manual — de ahí `conflicto`).
 */
import { useEffect, useState } from "react";
import { api } from "@/api";
import type { Bloque, ModoAuto, OrigenCelda, PlanSemana, RiegosSemana } from "@/api";
import type { Semana } from "@/lib/semana";
import { useAsync } from "@/lib/useAsync";
import { mergeAuto, nulos, type ResultadoSemana } from "../planUtils";

export function useAutoPlan(params: {
  campoId: string;
  semanas: Semana[];
  bloques: Bloque[];
  planesRef: React.MutableRefObject<Record<string, PlanSemana>>;
  guardarAhora: (lunes: string) => Promise<void>;
  actualizar: (lunes: string, mut: (p: PlanSemana) => PlanSemana) => void;
  ofrecerDeshacer: (texto: string, antes: (PlanSemana | undefined)[]) => void;
}) {
  const { campoId, semanas, bloques, planesRef, guardarAhora, actualizar, ofrecerDeshacer } = params;
  const clavesSemanas = semanas.map((s) => s.lunes).join(",");

  const [autoAbierto, setAutoAbierto] = useState(false);
  const [modoAuto, setModoAuto] = useState<ModoAuto>("historico");
  const [frecuenciaDias, setFrecuenciaDias] = useState(2);
  // Mientras no se elija otra cosa, lo que se usó la última vez.
  const [riegosElegidos, setRiegosSemana] = useState<RiegosSemana | null>(null);
  const ultimos = useAsync(() => api.riegosSemana(campoId), [campoId]);
  const riegosSemana = riegosElegidos ?? ultimos.data?.riegosSemana ?? { oriente: 6, poniente: 7, maxSecos: 1 };
  const [rango, setRango] = useState<{ desde: string; hasta: string }>({ desde: "", hasta: "" });
  const [bloquesSel, setBloquesSel] = useState<Set<string>>(new Set());
  const [conflicto, setConflicto] = useState<ResultadoSemana[] | null>(null);
  const [generando, setGenerando] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setRango({ desde: semanas[0].dias[0], hasta: semanas[semanas.length - 1].dias[6] });
  }, [clavesSemanas]); // eslint-disable-line react-hooks/exhaustive-deps

  const aplicarAuto = (rs: ResultadoSemana[], modo: "reemplazar" | "conservar") => {
    const antes = rs.map((r) => planesRef.current[r.lunes]);
    for (const { lunes, res } of rs)
      actualizar(lunes, (p) => ({
        ...mergeAuto(p, res, modo, bloques),
        config: {
          modo: modoAuto,
          frecuenciaDias,
          riegosSemana: modoAuto === "semanal" ? riegosSemana : p.config.riegosSemana,
        },
      }));
    ofrecerDeshacer("Plan automático aplicado", antes);
    setConflicto(null);
    setAutoAbierto(false);
  };

  const generar = async () => {
    setGenerando(true);
    setError(null);
    try {
      await Promise.all(semanas.map((s) => guardarAhora(s.lunes)));
      const rs: ResultadoSemana[] = [];
      for (const s of semanas) {
        const p = planesRef.current[s.lunes];
        if (!p) continue;
        const conRango = modoAuto !== "historico";
        const esSemanal = modoAuto === "semanal";
        const res = await api.autoPlan(campoId, {
          lunes: s.lunes,
          modo: modoAuto,
          frecuenciaDias,
          riegosSemana: esSemanal ? riegosSemana : undefined,
          // La semana anterior recién planificada todavía no está guardada: sin ella, el domingo y el lunes podrían quedar secos.
          horasPrevias: esSemanal ? rs[rs.length - 1]?.res.horas : undefined,
          desde: conRango ? rango.desde : undefined,
          hasta: conRango ? rango.hasta : undefined,
          bloques: conRango && bloquesSel.size ? [...bloquesSel] : undefined,
          horasActuales: p.horas,
          origenActual: p.origen,
        });
        rs.push({ lunes: s.lunes, res });
      }
      setAutoAbierto(false);
      if (rs.reduce((a, x) => a + x.res.conflictos.length, 0) > 0) setConflicto(rs);
      else aplicarAuto(rs, "reemplazar");
    } catch {
      setError("No se pudo generar el plan automático — reintenta.");
    } finally {
      setGenerando(false);
    }
  };

  /**
   * Borra lo planificado (origen "auto"/"manual") en `rango.desde`–`hasta`
   * para `bloquesSel` (vacío = todos), en las semanas visibles — mismo
   * alcance que `generar()`. Nunca toca un riego ya registrado (origen null
   * + valor: dato real de terreno/ICC). Pide confirmación en el popover
   * antes de llamarse — ver `AutoPopover`.
   */
  const vaciarRango = () => {
    const idsSel = bloquesSel.size ? bloquesSel : null; // null = todos
    const antes = semanas.map((s) => planesRef.current[s.lunes]);
    for (const s of semanas) {
      actualizar(s.lunes, (p) => {
        const horas = { ...p.horas };
        const origen = { ...p.origen };
        const riegoLargoDia = { ...p.riegoLargoDia };
        const anotaciones = { ...p.anotaciones };
        for (const b of bloques) {
          if (idsSel && !idsSel.has(b.id)) continue;
          const h = [...(p.horas[b.id] ?? nulos())];
          const o = [...(p.origen[b.id] ?? nulos<OrigenCelda | null>())];
          let cambio = false;
          for (let d = 0; d < 7; d++) {
            const fecha = s.dias[d];
            if (fecha < rango.desde || fecha > rango.hasta) continue;
            if (o[d] == null && h[d] != null) continue; // riego real registrado — no se toca
            if (h[d] != null || o[d] != null) cambio = true;
            h[d] = null;
            o[d] = null;
            delete anotaciones[`${b.id}|${d}`];
          }
          if (cambio) {
            horas[b.id] = h;
            origen[b.id] = o;
          }
          const dl = riegoLargoDia[b.id];
          if (dl != null && s.dias[dl] >= rango.desde && s.dias[dl] <= rango.hasta) {
            delete riegoLargoDia[b.id];
          }
        }
        return { ...p, horas, origen, riegoLargoDia, anotaciones };
      });
    }
    ofrecerDeshacer("Planificado borrado en el rango", antes);
    setAutoAbierto(false);
  };

  return {
    autoAbierto,
    setAutoAbierto,
    modoAuto,
    setModoAuto,
    frecuenciaDias,
    setFrecuenciaDias,
    riegosSemana,
    setRiegosSemana,
    rango,
    setRango,
    bloquesSel,
    setBloquesSel,
    conflicto,
    setConflicto,
    generando,
    error,
    generar,
    aplicarAuto,
    vaciarRango,
  };
}

export type UseAutoPlanResult = ReturnType<typeof useAutoPlan>;
