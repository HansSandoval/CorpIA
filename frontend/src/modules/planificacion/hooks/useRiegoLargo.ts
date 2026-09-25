/**
 * Override manual de riego largo por bloque (fecha "próximo" y/o ciclo en
 * días), y su ficha (último / próximo / días). No toca `horas` — eso es
 * responsabilidad exclusiva de `usePlanesSemana`. Ver PLANIFICACION_DISEÑO.md
 * §Q5.
 */
import { useMemo, useState } from "react";
import { useCampo } from "@/context/CampoProvider";
import { api } from "@/api";
import type { PlanSemana, RiegoLargoBloque } from "@/api";
import { diasEntre, type Semana } from "@/lib/semana";
import { useAsync } from "@/lib/useAsync";

/** Clave ausente = no toca ese campo; `null` explícito = lo borra. */
export type RiegoLargoPatch = { proximo?: string | null; frecuenciaDias?: number | null };

export function useRiegoLargo(params: {
  campoId: string;
  semanas: Semana[];
  setPlanes: React.Dispatch<React.SetStateAction<Record<string, PlanSemana>>>;
}) {
  const { campoId, semanas, setPlanes } = params;

  const largoQ = useAsync(() => api.riegoLargo(campoId), [campoId]);
  const [largoOverride, setLargoOverride] = useState<RiegoLargoBloque[] | null>(null);
  const largo = largoOverride ?? largoQ.data ?? null;
  const largoPorBloque = useMemo(() => new Map((largo ?? []).map((l) => [l.bloqueId, l])), [largo]);

  /** Guarda un patch parcial (próximo y/o frecuencia) — nunca toca horas. */
  const { soloLectura } = useCampo();
  const guardarRiegoLargo = async (bloqueId: string, patch: RiegoLargoPatch) => {
    if (soloLectura) return;
    const actualizado = await api.guardarRiegoLargo(campoId, bloqueId, patch);
    setLargoOverride(actualizado);
    const nuevo = actualizado.find((l) => l.bloqueId === bloqueId);
    // Semanas aún no guardadas: el marcador RL se recalcula en vivo, no queda
    // congelado en un plan persistido — reflejamos el cambio de una vez.
    setPlanes((cur) => {
      const next = { ...cur };
      for (const s of semanas) {
        const p = next[s.lunes];
        if (!p || p.guardado) continue;
        const [lunes, domingo] = [s.dias[0], s.dias[6]];
        const idx =
          nuevo?.proximo && nuevo.proximo >= lunes && nuevo.proximo <= domingo
            ? diasEntre(lunes, nuevo.proximo)
            : null;
        next[s.lunes] = { ...p, riegoLargoDia: { ...p.riegoLargoDia, [bloqueId]: idx } };
      }
      return next;
    });
  };

  return { largoQ, largoOverride, largo, largoPorBloque, guardarRiegoLargo };
}

export type UseRiegoLargoResult = ReturnType<typeof useRiegoLargo>;
