import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import * as bcrypt from "bcrypt";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { configurarApp } from "../src/configurar-app";
import { PrismaService } from "../src/prisma/prisma.service";
import { FUENTE_DATOS } from "../src/datos/fuente-datos";
import { FuenteExcel } from "../src/datos/fuente-excel";
import { CorreoService } from "../src/correo/correo.service";
import { CAMPO_CODIGO, PrismaFalso } from "./prisma-falso";

const CLAVE = "ClaveBuena123";

describe("Auth, roles y usuarios (Prisma en memoria)", () => {
  let app: INestApplication;
  let db: PrismaFalso;
  let tokenCorreo: string | null = null;

  beforeAll(async () => {
    db = new PrismaFalso();
    const hash = await bcrypt.hash(CLAVE, 4); // rounds bajo: solo velocidad de test
    const inicial = await bcrypt.hash("Corpia123", 4);
    db.agregarUsuario({ email: "admin@test.cl", passwordHash: hash, rol: "admin" });
    db.agregarUsuario({ email: "general@test.cl", passwordHash: hash, rol: "general" });
    db.agregarUsuario({ email: "campo@test.cl", passwordHash: hash, rol: "admin_campo" }, [CAMPO_CODIGO]);
    db.agregarUsuario({ email: "otrocampo@test.cl", passwordHash: hash, rol: "admin_campo" }, []);
    db.agregarUsuario({ email: "auditor@test.cl", passwordHash: hash, rol: "auditor" });
    db.agregarUsuario({ email: "inactivo@test.cl", passwordHash: hash, rol: "general", activo: false });
    db.agregarUsuario({ email: "nuevo@test.cl", passwordHash: inicial, rol: "general", debeCambiarPassword: true });
    db.agregarUsuario({ email: "bloqueable@test.cl", passwordHash: hash, rol: "general" });
    db.agregarUsuario({ email: "olvido@test.cl", passwordHash: hash, rol: "auditor" });

    const ref = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(db)
      .overrideProvider(FUENTE_DATOS)
      .useValue(new FuenteExcel())
      .compile();
    app = configurarApp(ref.createNestApplication());
    await app.init();

    const correo = app.get(CorreoService);
    jest.spyOn(correo, "recuperacion").mockImplementation(async (_p, _n, token) => {
      tokenCorreo = token;
      return true;
    });
    jest.spyOn(correo, "bienvenida").mockResolvedValue(true);
  });

  afterAll(() => app.close());

  const http = () => request(app.getHttpServer());

  /** Devuelve la cookie de sesión tras un login correcto. */
  async function entrar(email: string, password = CLAVE): Promise<string> {
    const res = await http().post("/auth/login").set("x-corpia", "1").send({ email, password }).expect(200);
    const cookie = (res.headers["set-cookie"] as unknown as string[]).find((c) => c.startsWith("corpia_sesion="))!;
    return cookie.split(";")[0];
  }

  describe("login", () => {
    it("deja la sesión en una cookie httpOnly SameSite=Strict y no devuelve el token en el cuerpo", async () => {
      const res = await http().post("/auth/login").set("x-corpia", "1").send({ email: "ADMIN@test.cl", password: CLAVE });
      expect(res.status).toBe(200);
      const cookie = (res.headers["set-cookie"] as unknown as string[])[0];
      expect(cookie).toMatch(/HttpOnly/);
      expect(cookie).toMatch(/SameSite=Strict/);
      expect(res.body.usuario.rol).toBe("admin");
      expect(JSON.stringify(res.body)).not.toMatch(/eyJ/);
    });

    it("clave incorrecta y correo inexistente dan el mismo 401", async () => {
      const a = await http().post("/auth/login").set("x-corpia", "1").send({ email: "admin@test.cl", password: "mala" });
      const b = await http().post("/auth/login").set("x-corpia", "1").send({ email: "nadie@test.cl", password: "mala" });
      expect(a.status).toBe(401);
      expect(b.status).toBe(401);
      expect(a.body.message).toBe(b.body.message);
    });

    it("usuario desactivado no entra", async () => {
      await http().post("/auth/login").set("x-corpia", "1").send({ email: "inactivo@test.cl", password: CLAVE }).expect(401);
    });

    it("5 intentos fallidos bloquean la cuenta aunque luego la clave sea correcta", async () => {
      for (let i = 0; i < 5; i++) {
        await http().post("/auth/login").set("x-corpia", "1").send({ email: "bloqueable@test.cl", password: "mala" });
      }
      await http().post("/auth/login").set("x-corpia", "1").send({ email: "bloqueable@test.cl", password: CLAVE }).expect(401);
      expect(db.bitacora.some((e) => e.accion === "cuenta_bloqueada")).toBe(true);
    });

    it("escrituras sin el header de la app se rechazan (CSRF)", async () => {
      await http().post("/auth/login").send({ email: "admin@test.cl", password: CLAVE }).expect(403);
    });
  });

  describe("sesión obligatoria", () => {
    it("sin sesión: 401 en datos y en la lista de campos", async () => {
      await http().get(`/campos/${CAMPO_CODIGO}/bloques`).expect(401);
      await http().get("/campos").expect(401);
    });

    it("cookie manipulada: 401", async () => {
      await http().get(`/campos/${CAMPO_CODIGO}/bloques`).set("Cookie", "corpia_sesion=no-es-un-jwt").expect(401);
    });

    it("logout cierra la sesión", async () => {
      const c = await entrar("general@test.cl");
      const res = await http().post("/auth/logout").set("Cookie", c).set("x-corpia", "1").expect(204);
      expect((res.headers["set-cookie"] as unknown as string[])[0]).toMatch(/corpia_sesion=;/);
    });
  });

  describe("clave inicial obligatoria de cambiar", () => {
    it("con clave inicial solo puede ver /auth/me y cambiarla; luego las sesiones viejas quedan inválidas", async () => {
      const vieja = await entrar("nuevo@test.cl", "Corpia123");
      const me = await http().get("/auth/me").set("Cookie", vieja).expect(200);
      expect(me.body.debeCambiarPassword).toBe(true);
      await http().get(`/campos/${CAMPO_CODIGO}/bloques`).set("Cookie", vieja).expect(403);

      const debil = await http()
        .post("/auth/cambiar-password")
        .set("Cookie", vieja)
        .set("x-corpia", "1")
        .send({ actual: "Corpia123", nueva: "corpia123" });
      expect(debil.status).toBe(400);

      const ok = await http()
        .post("/auth/cambiar-password")
        .set("Cookie", vieja)
        .set("x-corpia", "1")
        .send({ actual: "Corpia123", nueva: "Riego2026Seguro" })
        .expect(200);
      expect(ok.body.usuario.debeCambiarPassword).toBe(false);
      const nueva = (ok.headers["set-cookie"] as unknown as string[])[0].split(";")[0];

      await http().get(`/campos/${CAMPO_CODIGO}/bloques`).set("Cookie", vieja).expect(401);
      await http().get(`/campos/${CAMPO_CODIGO}/bloques`).set("Cookie", nueva).expect(200);
    });
  });

  describe("permisos por rol sobre los datos de un campo", () => {
    const escribir = (cookie: string) =>
      http()
        .put(`/campos/${CAMPO_CODIGO}/riego/largo`)
        .set("Cookie", cookie)
        .set("x-corpia", "1")
        .send({ bloqueId: "6001P", frecuenciaDias: 15 });

    it.each(["admin", "general", "campo", "otrocampo", "auditor"])("%s puede VER el campo", async (u) => {
      const c = await entrar(`${u}@test.cl`);
      await http().get(`/campos/${CAMPO_CODIGO}/bloques`).set("Cookie", c).expect(200);
    });

    it.each([
      ["admin", 200],
      ["general", 200],
      ["campo", 200], // admin_campo con el campo asignado
      ["otrocampo", 403], // admin_campo sin este campo
      ["auditor", 403],
    ])("%s escribiendo -> %i", async (u, esperado) => {
      const c = await entrar(`${u}@test.cl`);
      await escribir(c).expect(esperado);
    });

    it("auditor puede enviar el resumen ejecutivo (no modifica datos)", async () => {
      const c = await entrar("auditor@test.cl");
      const res = await http()
        .post(`/campos/${CAMPO_CODIGO}/resumen/ejecutivo/enviar`)
        .set("Cookie", c)
        .set("x-corpia", "1")
        .send({ destinatarios: ["gerencia@test.cl"] })
        .expect(200);
      expect(res.body).toEqual({ enviados: 0, smtpConfigurado: false });
    });
  });

  describe("administración de usuarios", () => {
    it("solo admin accede", async () => {
      for (const u of ["general", "campo", "auditor"]) {
        await http().get("/usuarios").set("Cookie", await entrar(`${u}@test.cl`)).expect(403);
      }
      await http().get("/usuarios").set("Cookie", await entrar("admin@test.cl")).expect(200);
    });

    it("admin crea un usuario que entra con Corpia123 y debe cambiarla", async () => {
      const admin = await entrar("admin@test.cl");
      const res = await http()
        .post("/usuarios")
        .set("Cookie", admin)
        .set("x-corpia", "1")
        .send({ nombre: "María Riego", email: "Maria@Test.cl", rol: "admin_campo", camposAsignados: [CAMPO_CODIGO] })
        .expect(201);
      expect(res.body.email).toBe("maria@test.cl");
      expect(res.body.debeCambiarPassword).toBe(true);
      const login = await http().post("/auth/login").set("x-corpia", "1").send({ email: "maria@test.cl", password: "Corpia123" });
      expect(login.body.usuario.debeCambiarPassword).toBe(true);
    });

    it("correo duplicado -> 409; admin_campo sin campo -> 400", async () => {
      const admin = await entrar("admin@test.cl");
      await http().post("/usuarios").set("Cookie", admin).set("x-corpia", "1")
        .send({ nombre: "Dup", email: "general@test.cl", rol: "auditor" }).expect(409);
      await http().post("/usuarios").set("Cookie", admin).set("x-corpia", "1")
        .send({ nombre: "Sin campo", email: "sincampo@test.cl", rol: "admin_campo" }).expect(400);
    });

    it("el admin no puede quitarse su propio rol ni desactivarse", async () => {
      const admin = await entrar("admin@test.cl");
      const yo = db.usuarios.find((u) => u.email === "admin@test.cl")!;
      await http().delete(`/usuarios/${yo.id}`).set("Cookie", admin).set("x-corpia", "1").expect(400);
    });

    it("desactivar a alguien cierra sus sesiones al instante", async () => {
      const suya = await entrar("general@test.cl");
      const admin = await entrar("admin@test.cl");
      const g = db.usuarios.find((u) => u.email === "general@test.cl")!;
      await http().delete(`/usuarios/${g.id}`).set("Cookie", admin).set("x-corpia", "1").expect(200);
      await http().get(`/campos/${CAMPO_CODIGO}/bloques`).set("Cookie", suya).expect(401);
    });
  });

  describe("recuperación por correo", () => {
    it("responde igual exista o no el correo", async () => {
      const a = await http().post("/auth/olvide-password").set("x-corpia", "1").send({ email: "nadie@test.cl" }).expect(200);
      const b = await http().post("/auth/olvide-password").set("x-corpia", "1").send({ email: "olvido@test.cl" }).expect(200);
      expect(a.body).toEqual(b.body);
      expect(tokenCorreo).toBeTruthy();
    });

    it("el enlace sirve una vez; guarda solo el hash del token", async () => {
      expect(db.tokens.some((t) => t.tokenHash === tokenCorreo)).toBe(false);
      await http()
        .post("/auth/restablecer-password")
        .set("x-corpia", "1")
        .send({ token: tokenCorreo, nueva: "NuevaClave2026" })
        .expect(200);
      await http()
        .post("/auth/restablecer-password")
        .set("x-corpia", "1")
        .send({ token: tokenCorreo, nueva: "OtraClave2026x" })
        .expect(400);
      await entrar("olvido@test.cl", "NuevaClave2026");
    });
  });
});
