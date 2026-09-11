/**
 * Editor de ETo histórico (mes × año). Ver PLANIFICACION_DISEÑO.md §4.2.
 */
import { useState } from "react";
import { api } from "@/api";
import type { EtoHistorico } from "@/api";
import { useAsync } from "@/lib/useAsync";

export function useEtoHistorico(campoId: string) {
  const [etoAbierto, setEtoAbierto] = useState(false);
  const etoQ = useAsync(() => api.etoHistoricoEditable(campoId), [campoId]);
  const [etoOverride, setEtoOverride] = useState<EtoHistorico | null>(null);
  const eto = etoOverride ?? etoQ.data ?? null;

  return { etoAbierto, setEtoAbierto, etoQ, etoOverride, setEtoOverride, eto };
}

export type UseEtoHistoricoResult = ReturnType<typeof useEtoHistorico>;
