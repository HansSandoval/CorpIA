/**
 * Campo activo + sus bloques y plantillas. Equivale al `CampoDataContext` del
 * mockup, pero cargando desde `api/` (hoy mock, mañana backend).
 *
 * En Fase 1 hay un solo campo (La Redonda), pero el selector y el filtrado por
 * `campoId` quedan hechos: agregar campos es solo seed, no código.
 */
import { useContext, useMemo, useState, type ReactNode } from "react";
import { api } from "@/api";
import { useAsync } from "@/lib/useAsync";
import { CampoCtx, type CampoCtxValue } from "./campo-store";
import { useAuth } from "./AuthProvider";

export function CampoProvider({ children }: { children: ReactNode }) {
  const { puedeEditar } = useAuth();
  const camposQ = useAsync(() => api.campos(), []);
  const [campoId, setCampoId] = useState<string | null>(null);

  const activoId = campoId ?? camposQ.data?.[0]?.id ?? "";
  const bloquesQ = useAsync(
    () => (activoId ? api.bloques(activoId) : Promise.resolve([])),
    [activoId],
  );
  const plantillasQ = useAsync(
    () => (activoId ? api.plantillas(activoId) : Promise.resolve([])),
    [activoId],
  );

  const value = useMemo<CampoCtxValue>(
    () => ({
      campos: camposQ.data ?? [],
      campo: (camposQ.data ?? []).find((c) => c.id === activoId),
      campoId: activoId,
      setCampoId,
      bloques: bloquesQ.data ?? [],
      plantillas: plantillasQ.data ?? [],
      cargando: camposQ.loading || bloquesQ.loading || plantillasQ.loading,
      soloLectura: !puedeEditar(activoId),
    }),
    [camposQ, bloquesQ, plantillasQ, activoId, puedeEditar],
  );

  return <CampoCtx.Provider value={value}>{children}</CampoCtx.Provider>;
}

export function useCampo(): CampoCtxValue {
  const ctx = useContext(CampoCtx);
  if (!ctx) throw new Error("useCampo fuera de <CampoProvider>");
  return ctx;
}
