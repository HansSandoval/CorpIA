import { useEffect } from "react";
import { EVENTO_SESION_RESTAURADA } from "@/api/client";
import type { ColaGuardado } from "./colaGuardado";

/**
 * Reintenta lo que quedó sin guardar: cada 15 s, al volver la señal y al volver a entrar tras
 * vencer la sesión. Mientras quede algo, el navegador pregunta antes de cerrar la página.
 * `hayMas`: cambios que todavía no entran a la cola (por ejemplo, esperando el debounce).
 */
export function useReintentos<T>(cola: ColaGuardado<T>, hayMas?: () => boolean) {
  useEffect(() => {
    const reintentar = () => void cola.reintentar();
    const cada15s = window.setInterval(reintentar, 15_000);
    const antesDeSalir = (e: BeforeUnloadEvent) => {
      if (cola.sucia() || hayMas?.()) e.preventDefault();
    };
    window.addEventListener("online", reintentar);
    window.addEventListener(EVENTO_SESION_RESTAURADA, reintentar);
    window.addEventListener("beforeunload", antesDeSalir);
    return () => {
      window.clearInterval(cada15s);
      window.removeEventListener("online", reintentar);
      window.removeEventListener(EVENTO_SESION_RESTAURADA, reintentar);
      window.removeEventListener("beforeunload", antesDeSalir);
    };
    // `hayMas` lee refs: no hace falta volver a suscribir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cola]);
}
