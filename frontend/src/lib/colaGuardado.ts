/**
 * Cola de guardado con control de versión, para lo que se guarda completo en cada cambio (la
 * semana del plan, los turnos). Sin React.
 *
 *  - Por clave va un guardado a la vez y siempre sale lo último: dos clics seguidos no pueden
 *    llegar en desorden ni pisarse.
 *  - Cada guardado lleva la versión que se leyó. Si el servidor responde 409 es que otra persona
 *    (o pestaña) guardó antes: se lee lo que quedó y se avisa en vez de pisarlo.
 *  - Si un guardado propio llegó pero su respuesta se perdió (mala señal), el reintento también
 *    recibe 409: se reconoce porque lo guardado es lo mismo que se mandó, y se sigue sin avisar.
 *  - Si falla por otra cosa, el cambio queda pendiente hasta `reintentar()`.
 */
export interface OperacionesCola<T> {
  /** Guarda y devuelve la versión que quedó. */
  enviar: (clave: string, dato: T, version: string | undefined) => Promise<string | undefined>;
  leer: (clave: string) => Promise<{ dato: T; version: string | undefined }>;
  igual: (a: T, b: T) => boolean;
  alGuardar?: (clave: string) => void;
  /** Otro guardó antes: `dato` es lo que hay ahora en el servidor. Lo propio de esa clave se descarta. */
  alChocar: (clave: string, dato: T) => void;
  alFallar?: (clave: string, error: unknown) => void;
}

interface Fila<T> {
  version: string | undefined;
  pendiente: { dato: T } | null;
  /** Lo que se mandó sin saber si llegó. */
  sinRespuesta: T[];
  trabajo: Promise<void> | null;
}

const estadoDe = (e: unknown): number | undefined => (e as { status?: number } | null)?.status;

export class ColaGuardado<T> {
  private filas = new Map<string, Fila<T>>();
  private op: OperacionesCola<T>;

  constructor(op: OperacionesCola<T>) {
    this.op = op;
  }

  private fila(clave: string): Fila<T> {
    let f = this.filas.get(clave);
    if (!f) this.filas.set(clave, (f = { version: undefined, pendiente: null, sinRespuesta: [], trabajo: null }));
    return f;
  }

  /**
   * Registra lo recién leído del servidor. Devuelve false (y no cambia nada) si hay algo propio
   * sin confirmar o si lo leído es más viejo que lo último guardado: entonces manda lo local.
   */
  cargada(clave: string, version: string | undefined): boolean {
    const f = this.fila(clave);
    if (this.sucia(clave) || (f.version && version && version < f.version)) return false;
    f.version = version;
    return true;
  }

  /**
   * Varias lecturas a la vez: registra sus versiones ahora y devuelve cómo mezclarlas con lo que hay
   * en pantalla, donde manda lo que se está editando (`ocupada`) o guardando.
   */
  leidas(lecturas: { clave: string; dato: T; version: string | undefined }[], ocupada: (clave: string) => boolean) {
    const r = lecturas.map(({ clave, dato, version }) => ({ clave, dato, sirve: !ocupada(clave) && this.cargada(clave, version) }));
    return (cur: Record<string, T>): Record<string, T> => Object.fromEntries(r.map(({ clave, dato, sirve }) => [clave, sirve ? dato : (cur[clave] ?? dato)]));
  }

  /** ¿Queda algo de esta clave (o de cualquiera) que el servidor no haya confirmado? */
  sucia(clave?: string): boolean {
    if (clave === undefined) return [...this.filas.keys()].some((k) => this.sucia(k));
    const f = this.filas.get(clave);
    return !!f && (f.pendiente !== null || f.trabajo !== null);
  }

  /** ¿Hay algo que falló y espera `reintentar()`? (Sirve dentro de los avisos: no cuenta el guardado en curso.) */
  hayPendientes(): boolean {
    return [...this.filas.values()].some((f) => f.pendiente !== null);
  }

  /** Termina cuando ese cambio se guardó, chocó o falló. */
  guardar(clave: string, dato: T): Promise<void> {
    this.fila(clave).pendiente = { dato };
    return this.vaciar(clave);
  }

  reintentar(): Promise<void[]> {
    return Promise.all([...this.filas.keys()].filter((k) => this.filas.get(k)!.pendiente).map((k) => this.vaciar(k)));
  }

  private vaciar(clave: string): Promise<void> {
    const f = this.fila(clave);
    f.trabajo ??= this.trabajar(clave, f).finally(() => {
      f.trabajo = null;
    });
    return f.trabajo;
  }

  private async trabajar(clave: string, f: Fila<T>): Promise<void> {
    while (f.pendiente) {
      const { dato } = f.pendiente;
      f.pendiente = null;
      const conservar = () => {
        f.pendiente ??= { dato }; // lo más nuevo manda
      };
      try {
        f.version = await this.op.enviar(clave, dato, f.version);
        f.sinRespuesta = [];
        if (!f.pendiente) this.op.alGuardar?.(clave);
      } catch (e) {
        const estado = estadoDe(e);
        if (estado === 409) {
          let actual: { dato: T; version: string | undefined };
          try {
            actual = await this.op.leer(clave);
          } catch (e2) {
            conservar();
            this.op.alFallar?.(clave, e2);
            return;
          }
          const propio = [dato, ...f.sinRespuesta].some((d) => this.op.igual(d, actual.dato));
          f.version = actual.version;
          f.sinRespuesta = [];
          if (propio) {
            conservar();
            continue;
          }
          f.pendiente = null;
          this.op.alChocar(clave, actual.dato);
          return;
        }
        if (estado === undefined || estado >= 500) f.sinRespuesta.push(dato);
        conservar();
        this.op.alFallar?.(clave, e);
        return;
      }
    }
  }
}

/** JSON con las claves ordenadas, para comparar lo mandado con lo que devuelve la base. */
export function ordenado(x: unknown): string {
  return JSON.stringify(x, (_k, v) =>
    v && typeof v === "object" && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : 1))) : v,
  );
}

/** Como `ordenado`, pero sin nulos ni vacíos: la base no guarda las celdas vacías del plan. */
export function canonico(x: unknown): string {
  return ordenado(limpiar(x)) ?? "null";
}

function limpiar(x: unknown): unknown {
  if (Array.isArray(x)) return x.map((v) => limpiar(v) ?? null);
  if (x === null || typeof x !== "object") return x ?? undefined;
  const pares = Object.entries(x)
    .map(([k, v]) => [k, limpiar(v)] as const)
    .filter(([, v]) => v !== undefined && !(Array.isArray(v) && v.every((i) => i === null)) && !(typeof v === "object" && v !== null && !Array.isArray(v) && !Object.keys(v).length));
  return Object.fromEntries(pares);
}
