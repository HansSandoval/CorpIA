/**
 * Revisión del entorno al arrancar. En producción un error de configuración es mejor
 * descubrirlo al encender (y que el contenedor no levante) que cuando alguien intenta entrar.
 *
 *  - `errores`: la API NO arranca.
 *  - `avisos`: arranca, pero queda escrito en el log qué falta.
 */
export interface RevisionEntorno {
  errores: string[];
  avisos: string[];
}

const LOCAL = /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?(\/|$)/i;

export function revisarEntorno(env: NodeJS.ProcessEnv = process.env): RevisionEntorno {
  const errores: string[] = [];
  const avisos: string[] = [];
  const produccion = env.NODE_ENV === "production";

  if (!env.DATABASE_URL?.trim()) errores.push("Falta DATABASE_URL.");

  if (!produccion) return { errores, avisos };

  const secreto = env.JWT_SECRET ?? "";
  if (secreto.length < 32 || secreto === "cambiar-en-produccion") {
    errores.push("JWT_SECRET falta o tiene menos de 32 caracteres.");
  }

  const appUrl = env.APP_URL?.trim() ?? "";
  const cors = (env.CORS_ORIGIN ?? "").split(",").map((x) => x.trim()).filter(Boolean);
  if (!appUrl) errores.push("Falta APP_URL (la dirección pública de la app: va en los enlaces de los correos).");
  else if (LOCAL.test(appUrl)) errores.push(`APP_URL apunta a un equipo local (${appUrl}): los enlaces de los correos no servirían a nadie más.`);
  if (cors.length === 0) errores.push("Falta CORS_ORIGIN (el origen público del frontend).");
  else if (cors.some((o) => LOCAL.test(o))) errores.push("CORS_ORIGIN incluye localhost: en producción debe ser la dirección pública.");
  else if (cors.some((o) => o === "*")) errores.push('CORS_ORIGIN no puede ser "*" (la sesión viaja en una cookie).');

  const https = /^https:\/\//i.test(appUrl);
  if (https && env.COOKIE_SECURE === "false") avisos.push("APP_URL es https pero COOKIE_SECURE=false: la cookie de sesión viajaría sin la marca Secure.");
  if (!https && appUrl && env.COOKIE_SECURE !== "false") {
    avisos.push("APP_URL no es https y la cookie de sesión es Secure: el navegador no la guardará. Sirve la app por HTTPS (o COOKIE_SECURE=false solo en red interna).");
  }
  if (!env.TRUST_PROXY) avisos.push("TRUST_PROXY no está definido: detrás de nginx/Caddy la IP real no se ve y el límite por IP agrupa a todos.");

  if (!env.SMTP_HOST?.trim()) {
    avisos.push("SMTP_HOST no está configurado: no saldrá ningún correo. Al crear una cuenta, el enlace de invitación se mostrará al administrador para entregarlo a mano.");
  } else {
    if (!env.SMTP_FROM?.trim() && !env.SMTP_USER?.trim()) avisos.push("Falta SMTP_FROM: los correos saldrían sin remitente claro.");
    if (env.SMTP_USER && !env.SMTP_PASS) errores.push("SMTP_USER está definido pero falta SMTP_PASS.");
  }

  if (env.RIEGO_SIMULADO === "true") avisos.push("RIEGO_SIMULADO=true en producción: se mostrarían horas inventadas donde falte riego real.");
  return { errores, avisos };
}
