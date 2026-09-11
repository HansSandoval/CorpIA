/**
 * Cliente HTTP mínimo para el backend NestJS.
 *
 * Hoy NO se usa (VITE_USE_MOCK=true). Cuando el backend exista:
 *   1. `cp .env.example .env.local` y poner VITE_USE_MOCK=false + VITE_API_URL
 *   2. no hay que tocar nada más: `api/index.ts` empieza a llamar acá.
 */
export const USE_MOCK =
  (import.meta.env.VITE_USE_MOCK ?? "true").toLowerCase() !== "false";

export const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:3000";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export async function http<T>(
  path: string,
  params?: Record<string, string | number | undefined>,
): Promise<T> {
  const url = new URL(path.replace(/^\//, ""), API_URL.replace(/\/?$/, "/"));
  if (params) {
    for (const [k, v] of Object.entries(params)) {
      if (v !== undefined) url.searchParams.set(k, String(v));
    }
  }
  const res = await fetch(url.toString(), {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    const cuerpo = await res.text().catch(() => "");
    throw new ApiError(res.status, `${res.status} ${res.statusText} — ${cuerpo}`.trim());
  }
  return res.json() as Promise<T>;
}

/** POST/PUT con cuerpo JSON. */
export async function send<T>(
  method: "POST" | "PUT" | "PATCH",
  path: string,
  body: unknown,
): Promise<T> {
  const url = new URL(path.replace(/^\//, ""), API_URL.replace(/\/?$/, "/"));
  const res = await fetch(url.toString(), {
    method,
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const cuerpo = await res.text().catch(() => "");
    throw new ApiError(res.status, `${res.status} ${res.statusText} — ${cuerpo}`.trim());
  }
  return res.json() as Promise<T>;
}

/** Simula la latencia de red para que el mock se sienta como la API real. */
export function demora<T>(valor: T, ms = 120): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(valor), ms));
}
