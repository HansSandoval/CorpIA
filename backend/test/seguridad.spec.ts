/**
 * Pruebas de seguridad: los ataques típicos contra una app web con sesión
 * (token falsificado/expirado, CSRF, inyección, abuso del envío de correos,
 * payloads enormes, asignación masiva de campos, fuga de detalles internos).
 * Complementa `auth.spec.ts` (login, bloqueo, roles, recuperación).
 */
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { JwtService } from "@nestjs/jwt";
import * as bcrypt from "bcrypt";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { configurarApp } from "../src/configurar-app";
import { PrismaService } from "../src/prisma/prisma.service";
import { FUENTE_DATOS } from "../src/datos/fuente-datos";
import { FuenteExcel } from "../src/datos/fuente-excel";
import { CAMPO_CODIGO, PrismaFalso } from "./prisma-falso";

const CLAVE = "ClaveBuena123";

async function crearApp(): Promise<{ app: INestApplication; db: PrismaFalso }> {
  const db = new PrismaFalso();
  const hash = await bcrypt.hash(CLAVE, 4);
  db.agregarUsuario({ email: "admin@test.cl", passwordHash: hash, rol: "admin" });
  db.agregarUsuario({ email: "general@test.cl", passwordHash: hash, rol: "general" });
  db.agregarUsuario({ email: "auditor@test.cl", passwordHash: hash, rol: "auditor" });
  db.agregarUsuario({ email: "nuevo@test.cl", passwordHash: await bcrypt.hash("Corpia123", 4), rol: "general", debeCambiarPassword: true });
  const ref = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PrismaService)
    .useValue(db)
    .overrideProvider(FUENTE_DATOS)
    .useValue(new FuenteExcel())
    .compile();
  const app = configurarApp(ref.createNestApplication());
  await app.init();
  return { app, db };
}

async function entrar(app: INestApplication, email: string, password = CLAVE): Promise<string> {
  const res = await request(app.getHttpServer()).post("/auth/login").set("x-corpia", "1").send({ email, password }).expect(200);
  return (res.headers["set-cookie"] as unknown as string[]).find((c) => c.startsWith("corpia_sesion="))!.split(";")[0];
}

const b64url = (o: unknown) => Buffer.from(JSON.stringify(o)).toString("base64url");

describe("Seguridad", () => {
  let app: INestApplication;
  let db: PrismaFalso;
  let admin: string;
  let usuarioId: string;
  const http = () => request(app.getHttpServer());
  const ENVIAR = `/campos/${CAMPO_CODIGO}/resumen/ejecutivo/enviar`;

  beforeAll(async () => {
    ({ app, db } = await crearApp());
    admin = await entrar(app, "admin@test.cl");
    usuarioId = (await http().get("/auth/me").set("Cookie", admin).expect(200)).body.id;
  });
  afterAll(() => app.close());

  describe("sesión obligatoria en todas las rutas de datos", () => {
    const rutas = [
      "/campos",
      `/campos/${CAMPO_CODIGO}/bloques`,
      `/campos/${CAMPO_CODIGO}/plantillas`,
      `/campos/${CAMPO_CODIGO}/resumen`,
      `/campos/${CAMPO_CODIGO}/resumen/ejecutivo`,
      `/campos/${CAMPO_CODIGO}/riego/comparacion`,
      `/campos/${CAMPO_CODIGO}/riego/tendencia`,
      `/campos/${CAMPO_CODIGO}/riego/registro`,
      `/campos/${CAMPO_CODIGO}/riego/meses`,
      `/campos/${CAMPO_CODIGO}/planificacion/semana?lunes=2026-09-21`,
      `/campos/${CAMPO_CODIGO}/programa-diario?fecha=2026-09-21`,
      `/campos/${CAMPO_CODIGO}/clima/diario`,
      "/usuarios",
    ];
    it.each(rutas)("GET %s sin sesión → 401", async (ruta) => {
      await http().get(ruta).expect(401);
    });

    it("POST enviar resumen sin sesión → 401 (aunque traiga el header de la app)", async () => {
      await http().post(ENVIAR).set("x-corpia", "1").send({ destinatarios: ["a@b.cl"] }).expect(401);
    });

    it("con la clave inicial pendiente no puede ver ni enviar el resumen → 403", async () => {
      const c = await entrar(app, "nuevo@test.cl", "Corpia123");
      await http().get(`/campos/${CAMPO_CODIGO}/resumen/ejecutivo`).set("Cookie", c).expect(403);
      await http().post(ENVIAR).set("Cookie", c).set("x-corpia", "1").send({ destinatarios: ["a@b.cl"] }).expect(403);
    });
  });

  describe("tokens falsificados o vencidos", () => {
    const ruta = `/campos/${CAMPO_CODIGO}/bloques`;

    it("firmado con otra clave → 401", async () => {
      const falso = new JwtService().sign({ sub: usuarioId, tv: 0 }, { secret: "otra-clave-que-no-es-la-del-servidor-123456" });
      await http().get(ruta).set("Cookie", `corpia_sesion=${falso}`).expect(401);
      await http().get(ruta).set("Authorization", `Bearer ${falso}`).expect(401);
    });

    it('algoritmo "none" (sin firma) → 401', async () => {
      const sinFirma = `${b64url({ alg: "none", typ: "JWT" })}.${b64url({ sub: usuarioId, tv: 0 })}.`;
      await http().get(ruta).set("Cookie", `corpia_sesion=${sinFirma}`).expect(401);
    });

    it("vencido → 401", async () => {
      const vencido = new JwtService().sign(
        { sub: usuarioId, tv: 0, exp: Math.floor(Date.now() / 1000) - 60 },
        { secret: process.env.JWT_SECRET },
      );
      await http().get(ruta).set("Cookie", `corpia_sesion=${vencido}`).expect(401);
    });

    it("versión de token vieja (sesión revocada) → 401", async () => {
      const viejo = new JwtService().sign({ sub: usuarioId, tv: -1 }, { secret: process.env.JWT_SECRET, expiresIn: "1h" });
      await http().get(ruta).set("Cookie", `corpia_sesion=${viejo}`).expect(401);
    });

    it("el token en la URL no sirve (no queda en logs ni historial)", async () => {
      const token = admin.split("=")[1];
      await http().get(`${ruta}?token=${token}`).expect(401);
      await http().get(`${ruta}?access_token=${token}`).expect(401);
    });
  });

  describe("CSRF", () => {
    it("envío del resumen sin el header de la app → 403, aun con sesión válida", async () => {
      await http().post(ENVIAR).set("Cookie", admin).send({ destinatarios: ["a@b.cl"] }).expect(403);
      await http().post(ENVIAR).set("Cookie", admin).set("x-corpia", "0").send({ destinatarios: ["a@b.cl"] }).expect(403);
    });

    it("un formulario de otro sitio (form-urlencoded, sin header) → 403", async () => {
      await http()
        .put(`/campos/${CAMPO_CODIGO}/riego/largo`)
        .set("Cookie", admin)
        .type("form")
        .send("bloqueId=6001P&frecuenciaDias=1")
        .expect(403);
    });
  });

  describe("inyección y datos maliciosos", () => {
    it.each([
      ["SQL en el campo", "la-redonda' OR '1'='1"],
      ["ruta relativa", "..%2F..%2F..%2Fetc%2Fpasswd"],
      ["comentario SQL", "la-redonda;--"],
    ])("%s → 404 sin detalles internos", async (_n, campo) => {
      const res = await http().get(`/campos/${campo}/bloques`).set("Cookie", admin).expect(404);
      const cuerpo = JSON.stringify(res.body);
      expect(cuerpo).not.toMatch(/stack|prisma|select |at \w+ \(/i);
    });

    it.each([
      `lunes=2026-09-21'; DROP TABLE registro_riego;--`,
      "lunes=2026-13-45",
      "semanas=1;DROP",
      "semanas=-3",
      "semanas=99999",
    ])("parámetro inválido (%s) → 400", async (q) => {
      const ruta = q.startsWith("semanas") ? "riego/tendencia" : "resumen/ejecutivo";
      await http().get(`/campos/${CAMPO_CODIGO}/${ruta}?${q}`).set("Cookie", admin).expect(400);
    });

    it("rango de comparación enorme → 400 (no se puede tumbar la base con una consulta)", async () => {
      await http().get(`/campos/${CAMPO_CODIGO}/riego/comparacion?desde=2016-01-01&hasta=2026-01-01`).set("Cookie", admin).expect(400);
    });

    it("errores de validación no filtran rutas de archivos ni trazas", async () => {
      const res = await http().get(`/campos/${CAMPO_CODIGO}/riego/tendencia?semanas=abc`).set("Cookie", admin).expect(400);
      expect(JSON.stringify(res.body)).not.toMatch(/node_modules|\.ts:|stack/i);
    });
  });

  describe("envío de correos (anti-abuso)", () => {
    const enviar = (body: unknown) => http().post(ENVIAR).set("Cookie", admin).set("x-corpia", "1").send(body as object);

    it("inyección de cabeceras en el destinatario → 400", async () => {
      await enviar({ destinatarios: ["a@b.cl\r\nBcc: victima@otro.cl"] }).expect(400);
      await enviar({ destinatarios: ["a@b.cl,otro@x.cl"] }).expect(400);
      await enviar({ destinatarios: ['"x"<a@b.cl>'] }).expect(400);
    });

    it("forma incorrecta o campos de más → 400", async () => {
      await enviar({ destinatarios: "a@b.cl" }).expect(400);
      await enviar({ destinatarios: ["a@b.cl"], cc: ["otro@x.cl"] }).expect(400);
      await enviar({ destinatarios: ["a@b.cl"], asunto: "Tu cuenta fue bloqueada" }).expect(400);
      await enviar({ destinatarios: ["a@b.cl"], lunes: "mañana" }).expect(400);
    });

    it("a un correo ajeno a la app y a la empresa → 400 y no sale ningún correo", async () => {
      const antes = db.bitacora.filter((b) => b.accion === "resumen_enviado").length;
      const res = await enviar({ destinatarios: ["general@test.cl", "externo@gmail.com"] }).expect(400);
      expect(res.body.message).toContain("externo@gmail.com");
      expect(res.body.message).not.toContain("general@test.cl");
      expect(db.bitacora.filter((b) => b.accion === "resumen_enviado").length).toBe(antes);
    });

    it("cada envío queda en la bitácora", async () => {
      const antes = db.bitacora.filter((b) => b.accion === "resumen_enviado").length;
      await enviar({ destinatarios: ["general@test.cl"] }).expect(200);
      await new Promise((r) => setTimeout(r, 10)); // la bitácora se escribe sin bloquear la respuesta
      expect(db.bitacora.filter((b) => b.accion === "resumen_enviado").length).toBe(antes + 1);
    });
  });

  describe("límite de envíos por IP", () => {
    it(`al pasar el límite (${process.env.RESUMEN_ENVIOS_10MIN}) responde 429`, async () => {
      const { app: otra } = await crearApp(); // contador limpio
      try {
        const c = await entrar(otra, "auditor@test.cl");
        const limite = Number(process.env.RESUMEN_ENVIOS_10MIN);
        for (let i = 0; i < limite; i++) {
          await request(otra.getHttpServer()).post(ENVIAR).set("Cookie", c).set("x-corpia", "1").send({ destinatarios: ["general@test.cl"] }).expect(200);
        }
        await request(otra.getHttpServer()).post(ENVIAR).set("Cookie", c).set("x-corpia", "1").send({ destinatarios: ["general@test.cl"] }).expect(429);
      } finally {
        await otra.close();
      }
    });
  });

  describe("cuerpos y asignación masiva", () => {
    it("cuerpo gigante → 413 (no se procesa)", async () => {
      await http()
        .post("/auth/login")
        .set("x-corpia", "1")
        .send({ email: "admin@test.cl", password: "x".repeat(300_000) })
        .expect(413);
    });

    it("JSON mal formado → 400 con mensaje propio (no 500, no el error interno)", async () => {
      const res = await http()
        .post("/auth/login")
        .set("x-corpia", "1")
        .set("Content-Type", "application/json")
        .send('{"email": "admin@test.cl", "password": ')
        .expect(400);
      expect(res.body.message).toBe("El cuerpo de la solicitud no es JSON válido.");
      expect(JSON.stringify(res.body)).not.toMatch(/Unexpected|position|SyntaxError/);
    });

    it("un usuario no admin no puede crear usuarios ni cambiar roles", async () => {
      const g = await entrar(app, "general@test.cl");
      await http().post("/usuarios").set("Cookie", g).set("x-corpia", "1").send({ nombre: "X", email: "x@test.cl", rol: "admin" }).expect(403);
      await http().patch(`/usuarios/${usuarioId}`).set("Cookie", g).set("x-corpia", "1").send({ rol: "auditor" }).expect(403);
    });

    it("el admin no puede colar campos internos al crear un usuario (hash, bloqueo, versión de token)", async () => {
      for (const extra of [{ passwordHash: "$2b$04$x" }, { tokenVersion: 99 }, { debeCambiarPassword: false }, { intentosFallidos: 0 }]) {
        await http()
          .post("/usuarios")
          .set("Cookie", admin)
          .set("x-corpia", "1")
          .send({ nombre: "Colado", email: "colado@test.cl", rol: "general", ...extra })
          .expect(400);
      }
    });
  });

  describe("cabeceras de seguridad", () => {
    it("helmet activo y sin X-Powered-By", async () => {
      const res = await http().get("/campos").set("Cookie", admin).expect(200);
      expect(res.headers["x-powered-by"]).toBeUndefined();
      expect(res.headers["x-content-type-options"]).toBe("nosniff");
      expect(res.headers["x-frame-options"]).toBeDefined();
      expect(res.headers["content-security-policy"]).toContain("frame-ancestors 'self'");
      expect(res.headers["strict-transport-security"]).toBeDefined();
    });

    it("CORS no habilita orígenes desconocidos", async () => {
      const res = await http().get("/campos").set("Origin", "https://sitio-malicioso.example").set("Cookie", admin);
      expect(res.headers["access-control-allow-origin"]).not.toBe("https://sitio-malicioso.example");
    });
  });
});
