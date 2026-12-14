import { useEffect, useState } from "react";
import { ApiError, EVENTO_SESION_RESTAURADA } from "@/api/client";

export interface AsyncState<T> {
  data: T | undefined;
  loading: boolean;
  error: Error | undefined;
}

/**
 * Carga de datos declarativa. `deps` controla cuándo recargar.
 * Pensada para que cambiar el mock por `fetch` no obligue a tocar los módulos.
 * Lo que falló porque la sesión venció se vuelve a pedir solo al entrar de nuevo.
 */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]): AsyncState<T> {
  const [state, setState] = useState<AsyncState<T>>({
    data: undefined,
    loading: true,
    error: undefined,
  });

  const [vuelta, setVuelta] = useState(0);
  const sinSesion = state.error instanceof ApiError && state.error.status === 401;
  useEffect(() => {
    if (!sinSesion) return;
    const otra = () => setVuelta((v) => v + 1);
    window.addEventListener(EVENTO_SESION_RESTAURADA, otra);
    return () => window.removeEventListener(EVENTO_SESION_RESTAURADA, otra);
  }, [sinSesion]);

  useEffect(() => {
    let vivo = true;
    setState((s) => ({ ...s, loading: true, error: undefined }));
    fn()
      .then((data) => vivo && setState({ data, loading: false, error: undefined }))
      .catch((error: Error) => vivo && setState({ data: undefined, loading: false, error }));
    return () => {
      vivo = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, vuelta]);

  return state;
}
