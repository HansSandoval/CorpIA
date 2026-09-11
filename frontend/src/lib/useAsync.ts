import { useEffect, useState } from "react";

export interface AsyncState<T> {
  data: T | undefined;
  loading: boolean;
  error: Error | undefined;
}

/**
 * Carga de datos declarativa. `deps` controla cuándo recargar.
 * Pensada para que cambiar el mock por `fetch` no obligue a tocar los módulos.
 */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[]): AsyncState<T> {
  const [state, setState] = useState<AsyncState<T>>({
    data: undefined,
    loading: true,
    error: undefined,
  });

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
  }, deps);

  return state;
}
