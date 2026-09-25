import { createContext } from "react";
import type { Bloque, Campo, Plantilla } from "@/api";

export interface CampoCtxValue {
  campos: Campo[];
  campo: Campo | undefined;
  campoId: string;
  setCampoId: (id: string) => void;
  bloques: Bloque[];
  plantillas: Plantilla[];
  cargando: boolean;
  /** El usuario no puede modificar este campo (auditor, o admin de otro campo). */
  soloLectura: boolean;
}

/**
 * El contexto vive en su propio módulo (sin componentes) para que React Fast
 * Refresh no lo recree en cada HMR — si no, los consumidores quedan apuntando a
 * un Provider viejo y tiran "useCampo fuera de <CampoProvider>".
 */
export const CampoCtx = createContext<CampoCtxValue | null>(null);
