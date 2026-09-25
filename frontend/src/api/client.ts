/**
 * Cliente HTTP para el backend NestJS.
 *
 * La sesión viaja en una cookie httpOnly que pone el backend (`credentials:
 * "include"`); el JavaScript nunca ve el token. Toda escritura manda el
 * header `X-CorpIA: 1` (el backend rechaza escrituras sin él: CSRF).
 * Un 401 dispara el evento `corpia:sesion-expirada` y la app vuelve al login.
 * Login y usuarios SIEMPRE van al backend; los datos de riego respetan
 * `VITE_USE_MOCK`.
 */
export const USE_MOCK =
  (import.meta.env.VITE_USE_MOCK ?? "true").toLowerCase() !== "false";

export const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:3000";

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

/** Simula la latencia de red para que el mock se sienta como la API real. */
export function demora<T>(valor: T, ms = 120): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(valor), ms));
}
