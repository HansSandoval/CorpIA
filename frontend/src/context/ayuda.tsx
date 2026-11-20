/**
 * Modo ayuda: cuando está activo, cada sección muestra un recorrido paso a
 * paso que explica lo importante (ver `@/design/Recorrido` y `@/lib/ayuda`).
 * Apagado no se ve nada. Se recuerda en el navegador.
 */
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

const CLAVE = "corpia.ayuda";

interface AyudaCtxValue {
  activa: boolean;
  alternar: () => void;
}

const AyudaCtx = createContext<AyudaCtxValue>({ activa: false, alternar: () => {} });

function leer(): boolean {
  try {
    return localStorage.getItem(CLAVE) === "1";
  } catch {
    return false;
  }
}

export function AyudaProvider({ children }: { children: ReactNode }) {
  const [activa, setActiva] = useState(leer);
  const alternar = useCallback(() => {
    setActiva((v) => {
      try {
        localStorage.setItem(CLAVE, v ? "0" : "1");
        // Al encenderla, cada sección vuelve a mostrar su recorrido desde el principio.
        if (!v) localStorage.removeItem("corpia.ayuda.vistas");
      } catch {
        /* sin almacenamiento */
      }
      return !v;
    });
  }, []);
  const valor = useMemo(() => ({ activa, alternar }), [activa, alternar]);
  return <AyudaCtx.Provider value={valor}>{children}</AyudaCtx.Provider>;
}

export const useAyuda = () => useContext(AyudaCtx);
