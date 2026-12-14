/**
 * Cliente HTTP para el backend NestJS.
 *
 * La sesión viaja en una cookie httpOnly que pone el backend (`credentials:
 * "include"`); el JavaScript nunca ve el token. Toda escritura manda el
 * header `X-CorpIA: 1` (el backend rechaza escrituras sin él: CSRF).
 * Un 401 dispara el evento `corpia:sesion-expirada` y la app pide entrar de nuevo (ver `AuthProvider`).
 * Login y usuarios SIEMPRE van al backend; los datos de riego respetan
 * `VITE_USE_MOCK`.
 */
/**
 * En desarrollo los datos son locales por defecto (sin backend). En una
 * compilación de producción NUNCA se usan datos locales salvo que se pida
 * explícitamente: si la variable falta, la app habla con el servidor. Así una
 * versión publicada no guarda planes solo en el navegador de quien la usa.
 */
export const USE_MOCK = import.meta.env.DEV
  ? (import.meta.env.VITE_USE_MOCK ?? "true").toLowerCase() !== "false"
  : (import.meta.env.VITE_USE_MOCK ?? "false").toLowerCase() === "true";

/** En desarrollo, el backend local. En producción, el mismo dominio (, detrás de nginx); nunca localhost. */
export const API_URL =
  import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? "http://localhost:3000" : "/api");

/**
 * URL absoluta hacia el backend. `VITE_API_URL` puede ser absoluta
 * (`http://localhost:3000`) o relativa (`/api`, detrás del proxy de nginx en
 * Docker): `new URL(path, "/api/")` a secas lanza "Invalid URL" con una base
 * relativa, así que se resuelve contra el origen de la página.
 */
function urlApi(path: string): URL {
  const base = API_URL.replace(/\/?$/, "/");
  return new URL(path.replace(/^\//, ""), new URL(base, window.location.origin));
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export const EVENTO_SESION_EXPIRADA = "corpia:sesion-expirada";
/** Se volvió a entrar sin salir de la pantalla: lo que quedó sin guardar se puede reintentar. */
export const EVENTO_SESION_RESTAURADA = "corpia:sesion-restaurada";

/**
 * Con la sesión vencida nada sale hacia el servidor (salvo `/auth/…`): si en otra pestaña entra otra
 * persona, los reintentos de esta no pueden guardar con su sesión.
 */
let sesionVencida = false;
export const marcarSesionVencida = (v: boolean) => {
  sesionVencida = v;
};
function exigirSesion(url: URL) {
  if (sesionVencida && !url.pathname.includes("/auth/")) throw new ApiError(401, "Tu sesión venció. Entra de nuevo.");
}

/** Mensaje legible del cuerpo de error del backend (`{ message: string | string[] }`). */
async function errorDe(res: Response): Promise<ApiError> {
  let mensaje = `${res.status} ${res.statusText}`;
  try {
    const cuerpo = (await res.json()) as { message?: string | string[] };
    if (cuerpo.message) mensaje = Array.isArray(cuerpo.message) ? cuerpo.message.join(" ") : cuerpo.message;
  } catch {
    /* sin cuerpo JSON */
  }
  if (res.status === 401) window.dispatchEvent(new Event(EVENTO_SESION_EXPIRADA));
  return new ApiError(res.status, mensaje);
}

async function pedir<T>(method: string, url: URL, body?: unknown): Promise<T> {
  exigirSesion(url);
  const headers: Record<string, string> = { Accept: "application/json" };
  if (method !== "GET") headers["X-CorpIA"] = "1";
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(url.toString(), {
    method,
    headers,
    credentials: "include",
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw await errorDe(res);
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export function http<T>(path: string, params?: Record<string, string | number | undefined>): Promise<T> {
  const url = urlApi(path);
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined) url.searchParams.set(k, String(v));
    }
  }
  return pedir<T>("GET", url);
}

/** POST/PUT/PATCH/DELETE con cuerpo JSON opcional. */
export function send<T>(method: "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<T> {
  return pedir<T>(method, urlApi(path), body);
}

/** POST de un archivo (multipart). El navegador pone el Content-Type con su límite; acá no se fija. */
export async function subir<T>(path: string, campo: string, archivo: File): Promise<T> {
  const cuerpo = new FormData();
  cuerpo.append(campo, archivo, archivo.name);
  const url = urlApi(path);
  exigirSesion(url);
  const res = await fetch(url.toString(), {
    method: "POST",
    headers: { Accept: "application/json", "X-CorpIA": "1" },
    credentials: "include",
    body: cuerpo,
  });
  if (!res.ok) throw await errorDe(res);
  return res.json() as Promise<T>;
}

/** Simula la latencia de red para que el mock se sienta como la API real. */
export function demora<T>(valor: T, ms = 120): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(valor), ms));
}
