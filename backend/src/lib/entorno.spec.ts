import { revisarEntorno } from "./entorno";

const PROD_OK = {
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://app:x@db:5432/riego",
  JWT_SECRET: "a".repeat(48),
  APP_URL: "https://riego.corporaglobal.cl",
  CORS_ORIGIN: "https://riego.corporaglobal.cl",
  TRUST_PROXY: "1",
  SMTP_HOST: "smtp.ejemplo.cl",
  SMTP_FROM: "CorpIA <no-reply@corporaglobal.cl>",
} as NodeJS.ProcessEnv;

describe("revisarEntorno", () => {
  it("una configuración de producción completa no tiene errores ni avisos", () => {
    expect(revisarEntorno(PROD_OK)).toEqual({ errores: [], avisos: [] });
  });

  it("en desarrollo solo exige la base", () => {
    expect(revisarEntorno({ DATABASE_URL: "postgresql://x" } as NodeJS.ProcessEnv).errores).toEqual([]);
    expect(revisarEntorno({} as NodeJS.ProcessEnv).errores).toEqual(["Falta DATABASE_URL."]);
  });

  it("en producción no arranca sin un secreto largo", () => {
    expect(revisarEntorno({ ...PROD_OK, JWT_SECRET: "corto" }).errores.join()).toMatch(/JWT_SECRET/);
    expect(revisarEntorno({ ...PROD_OK, JWT_SECRET: "cambiar-en-produccion" }).errores.join()).toMatch(/JWT_SECRET/);
    expect(revisarEntorno({ ...PROD_OK, JWT_SECRET: undefined }).errores.join()).toMatch(/JWT_SECRET/);
  });

  it("no acepta direcciones locales ni comodines en producción", () => {
    expect(revisarEntorno({ ...PROD_OK, APP_URL: "http://localhost:5173" }).errores.join()).toMatch(/APP_URL/);
    expect(revisarEntorno({ ...PROD_OK, CORS_ORIGIN: "http://localhost:5173" }).errores.join()).toMatch(/CORS_ORIGIN/);
    expect(revisarEntorno({ ...PROD_OK, CORS_ORIGIN: "*" }).errores.join()).toMatch(/CORS_ORIGIN/);
    expect(revisarEntorno({ ...PROD_OK, APP_URL: undefined }).errores.join()).toMatch(/APP_URL/);
  });

  it("sin SMTP arranca, pero lo avisa y explica qué pasa con las invitaciones", () => {
    const r = revisarEntorno({ ...PROD_OK, SMTP_HOST: undefined, SMTP_FROM: undefined });
    expect(r.errores).toEqual([]);
    expect(r.avisos.join()).toMatch(/SMTP_HOST[^.]*no está configurado/);
  });

  it("SMTP con usuario pero sin clave es un error", () => {
    expect(revisarEntorno({ ...PROD_OK, SMTP_USER: "u" }).errores.join()).toMatch(/SMTP_PASS/);
  });

  it("avisa de cookie insegura, https sin cookie Secure y de proxy sin configurar", () => {
    expect(revisarEntorno({ ...PROD_OK, COOKIE_SECURE: "false" }).avisos.join()).toMatch(/COOKIE_SECURE/);
    expect(revisarEntorno({ ...PROD_OK, APP_URL: "http://intranet.cl", CORS_ORIGIN: "http://intranet.cl" }).avisos.join()).toMatch(/no es https/);
    expect(revisarEntorno({ ...PROD_OK, TRUST_PROXY: undefined }).avisos.join()).toMatch(/TRUST_PROXY/);
    expect(revisarEntorno({ ...PROD_OK, RIEGO_SIMULADO: "true" }).avisos.join()).toMatch(/RIEGO_SIMULADO/);
  });
});
