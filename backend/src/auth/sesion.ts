import type { CookieOptions, Request } from "express";
import { segundosDe } from "./auth.service";

/**
 * La sesión es un JWT en una cookie httpOnly (el JavaScript de la página no
 * puede leerla: un XSS no roba la sesión). `SameSite=Strict` evita que otro
 * sitio la use (CSRF); además las escrituras exigen el header `X-CorpIA`
 * (ver `configurar-app.ts`). También se acepta `Authorization: Bearer` para
 * scripts y la prueba de carga.
 */
export const COOKIE_SESION = "corpia_sesion";

const PLACEHOLDER = "cambiar-en-produccion";

/** Única fuente del secreto JWT. En producción no arranca con el placeholder ni con uno corto. */
export function jwtSecret(): string {
  const s = process.env.JWT_SECRET ?? PLACEHOLDER;
  if (process.env.NODE_ENV === "production" && (s === PLACEHOLDER || s.length < 32)) {
    throw new Error("JWT_SECRET no configurado (o < 32 caracteres) en producción. Genera uno random y ponlo en el entorno.");
  }
  return s;
}

export function opcionesCookie(): CookieOptions {
  const secure =
    process.env.COOKIE_SECURE != null ? process.env.COOKIE_SECURE === "true" : process.env.NODE_ENV === "production";
  return {
    httpOnly: true,
    sameSite: "strict",
    secure,
    path: "/",
    maxAge: segundosDe(process.env.JWT_EXPIRES_IN ?? "8h") * 1000,
  };
}

export function tokenDeRequest(req: Request): string | null {
  const cookie = (req.cookies as Record<string, string> | undefined)?.[COOKIE_SESION];
  if (cookie) return cookie;
  const h = req.headers.authorization;
  const [tipo, token] = (Array.isArray(h) ? h[0] : h ?? "").split(" ");
  return tipo === "Bearer" && token ? token : null;
}

export interface PayloadSesion {
  sub: string;
  tv: number;
}
