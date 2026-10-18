/**
 * El envío de correos contra un servidor SMTP REAL (en proceso, por el protocolo de verdad):
 * lo que sale por el cable es lo que recibiría un buzón. Es la prueba de que «crear una cuenta
 * manda el correo de invitación» funciona de punta a punta, sin depender de un proveedor.
 */
import { SMTPServer, type SMTPServerAuthentication, type SMTPServerSession } from "smtp-server";
import { simpleParser, type ParsedMail } from "mailparser";
import type { AddressInfo } from "node:net";
import { CorreoService } from "./correo.service";

interface Servidor {
  puerto: number;
  recibidos: ParsedMail[];
  cerrar: () => Promise<void>;
}

/** Servidor SMTP de prueba. `credenciales` activa la autenticación obligatoria. */
async function levantar(credenciales?: { user: string; pass: string }): Promise<Servidor> {
  const recibidos: ParsedMail[] = [];
  const servidor = new SMTPServer({
    secure: false,
    disabledCommands: credenciales ? ["STARTTLS"] : ["STARTTLS", "AUTH"],
    authOptional: !credenciales,
    allowInsecureAuth: true,
    onAuth(auth: SMTPServerAuthentication, _s: SMTPServerSession, cb) {
      if (auth.username === credenciales?.user && auth.password === credenciales?.pass) return cb(null, { user: auth.username });
      cb(new Error("Credenciales inválidas"));
    },
    onData(stream, _session, cb) {
      simpleParser(stream)
        .then((m) => {
          recibidos.push(m);
          cb();
        })
        .catch(cb);
    },
  });
  await new Promise<void>((ok) => servidor.listen(0, "127.0.0.1", ok));
  return {
    puerto: (servidor.server.address() as AddressInfo).port,
    recibidos,
    cerrar: () => new Promise<void>((ok) => servidor.close(() => ok())),
  };
}

const ENTORNO = ["SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASS", "SMTP_FROM", "SMTP_SECURE", "APP_URL"] as const;

describe("CorreoService contra un servidor SMTP real", () => {
  const guardado: Record<string, string | undefined> = {};
  beforeAll(() => ENTORNO.forEach((k) => (guardado[k] = process.env[k])));
  afterEach(() => ENTORNO.forEach((k) => (guardado[k] === undefined ? delete process.env[k] : (process.env[k] = guardado[k]))));

  function configurar(puerto: number, extra: Record<string, string> = {}) {
    process.env.SMTP_HOST = "127.0.0.1";
    process.env.SMTP_PORT = String(puerto);
    process.env.SMTP_FROM = "CorpIA <no-reply@corporaglobal.cl>";
    process.env.APP_URL = "https://riego.corporaglobal.cl";
    delete process.env.SMTP_USER;
    delete process.env.SMTP_PASS;
    Object.assign(process.env, extra);
    return new CorreoService();
  }

  it("la invitación llega al destinatario con el enlace y SIN ninguna contraseña", async () => {
    const srv = await levantar();
    try {
      const correo = configurar(srv.puerto);
      const token = "tok_abc-123_XYZ";
      expect(await correo.invitacion("maria@corporaglobal.cl", "María Riego", token, 72)).toBe(true);

      expect(srv.recibidos).toHaveLength(1);
      const m = srv.recibidos[0];
      expect(m.to).toMatchObject({ text: "maria@corporaglobal.cl" });
      expect(m.from?.value[0]).toMatchObject({ name: "CorpIA", address: "no-reply@corporaglobal.cl" });
      expect(m.subject).toBe("Tu acceso a CorpIA");
      const enlace = "https://riego.corporaglobal.cl/?restablecer=tok_abc-123_XYZ";
      expect(m.text).toContain(enlace);
      expect(m.html).toContain(`href="${enlace}"`);
      expect(m.text).toContain("72 horas");
      expect(`${m.text} ${m.html}`).not.toMatch(/contraseña inicial|Corpia123/i);
    } finally {
      await srv.cerrar();
    }
  });

  it("un nombre con HTML no se inyecta en el correo (se escapa)", async () => {
    const srv = await levantar();
    try {
      const correo = configurar(srv.puerto);
      await correo.invitacion("x@corporaglobal.cl", `<img src=x onerror=alert(1)>"`, "t", 72);
      const html = String(srv.recibidos[0].html);
      expect(html).not.toContain("<img src=x");
      expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    } finally {
      await srv.cerrar();
    }
  });

  it("el token del enlace se codifica para URL (no rompe el enlace ni permite colar parámetros)", () => {
    process.env.APP_URL = "https://riego.corporaglobal.cl/";
    expect(new CorreoService().urlInvitacion("a b&c=d")).toBe("https://riego.corporaglobal.cl/?restablecer=a%20b%26c%3Dd");
  });

  it("autentica con usuario y clave cuando el servidor los exige", async () => {
    const srv = await levantar({ user: "apikey", pass: "secreto" });
    try {
      const correo = configurar(srv.puerto, { SMTP_USER: "apikey", SMTP_PASS: "secreto" });
      expect(await correo.recuperacion("a@corporaglobal.cl", "Ana", "tok", 30)).toBe(true);
      expect(srv.recibidos).toHaveLength(1);
      expect(srv.recibidos[0].subject).toBe("Restablecer contraseña — CorpIA");
    } finally {
      await srv.cerrar();
    }
  });

  it("con credenciales equivocadas NO lanza: devuelve false y el flujo que lo pidió sigue", async () => {
    const srv = await levantar({ user: "apikey", pass: "secreto" });
    try {
      const correo = configurar(srv.puerto, { SMTP_USER: "apikey", SMTP_PASS: "equivocada" });
      expect(await correo.invitacion("a@corporaglobal.cl", "Ana", "tok", 72)).toBe(false);
      expect(srv.recibidos).toHaveLength(0);
    } finally {
      await srv.cerrar();
    }
  });

  it("con el servidor SMTP caído tampoco lanza", async () => {
    const srv = await levantar();
    const puerto = srv.puerto;
    await srv.cerrar();
    const correo = configurar(puerto);
    expect(await correo.invitacion("a@corporaglobal.cl", "Ana", "tok", 72)).toBe(false);
  });

  it("sin SMTP configurado no envía y devuelve false", async () => {
    delete process.env.SMTP_HOST;
    const correo = new CorreoService();
    expect(correo.smtpConfigurado).toBe(false);
    expect(await correo.invitacion("a@corporaglobal.cl", "Ana", "tok", 72)).toBe(false);
  });

  it("el correo de prueba llega y dice que es una prueba", async () => {
    const srv = await levantar();
    try {
      const correo = configurar(srv.puerto);
      expect(await correo.prueba("admin@corporaglobal.cl")).toBe(true);
      expect(srv.recibidos[0].subject).toBe("Prueba de correo — CorpIA");
    } finally {
      await srv.cerrar();
    }
  });
});
