import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import * as bcrypt from "bcrypt";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { configurarApp } from "../src/configurar-app";
import { PrismaService } from "../src/prisma/prisma.service";

const CAMPO_UUID = "11111111-1111-1111-1111-111111111111";
const CAMPO_CODIGO = "la-redonda"; // campo real del Excel — CampoAccessGuard también lo valida ahí

interface UsuarioFake {
  id: string;
  email: string;
  nombre: string;
  passwordHash: string;
  activo: boolean;
}
interface UsuarioCampoFake {
  usuarioId: string;
  campoId: string;
  rol: "admin" | "jefe" | "operador";
}

describe("Auth (Prisma simulado — no requiere Postgres real)", () => {
  let app: INestApplication;
  let usuarios: UsuarioFake[];
  let usuarioCampos: UsuarioCampoFake[];

  beforeAll(async () => {
    process.env.AUTH_ENFORCE = "true";
    process.env.JWT_SECRET = "secreto-de-test-bien-largo-no-es-el-placeholder";

    const hash = await bcrypt.hash("clave-correcta-123", 4); // rounds bajo — solo velocidad de test
    usuarios = [
      { id: "u-admin", email: "admin@test.com", nombre: "Admin", passwordHash: hash, activo: true },
      { id: "u-operador", email: "operador@test.com", nombre: "Operador", passwordHash: hash, activo: true },
      { id: "u-inactivo", email: "inactivo@test.com", nombre: "Inactivo", passwordHash: hash, activo: false },
      { id: "u-sinacceso", email: "sinacceso@test.com", nombre: "Sin Acceso", passwordHash: hash, activo: true },
    ];
    usuarioCampos = [
      { usuarioId: "u-admin", campoId: CAMPO_UUID, rol: "admin" },
      { usuarioId: "u-operador", campoId: CAMPO_UUID, rol: "operador" },
      // "u-sinacceso" deliberadamente sin fila acá.
    ];

    const prismaMock = {
      usuario: {
        findUnique: jest.fn(({ where }: { where: { email?: string; id?: string } }) =>
          Promise.resolve(usuarios.find((u) => (where.email ? u.email === where.email : u.id === where.id)) ?? null),
        ),
      },
      usuarioCampo: {
        findUnique: jest.fn(
          ({ where }: { where: { usuarioId_campoId: { usuarioId: string; campoId: string } } }) => {
            const { usuarioId, campoId } = where.usuarioId_campoId;
            return Promise.resolve(
              usuarioCampos.find((uc) => uc.usuarioId === usuarioId && uc.campoId === campoId) ?? null,
            );
          },
        ),
        findMany: jest.fn(({ where }: { where: { usuarioId: string } }) =>
          Promise.resolve(
            usuarioCampos
              .filter((uc) => uc.usuarioId === where.usuarioId)
              .map((uc) => ({ rol: uc.rol, campo: { codigo: CAMPO_CODIGO } })),
          ),
        ),
      },
      campo: {
        findUnique: jest.fn(({ where }: { where: { codigo: string } }) =>
          Promise.resolve(where.codigo === CAMPO_CODIGO ? { id: CAMPO_UUID, codigo: CAMPO_CODIGO } : null),
        ),
      },
    };

    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(prismaMock)
      .compile();
    app = configurarApp(moduleRef.createNestApplication());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  function login(email: string, password: string) {
    return request(app.getHttpServer()).post("/auth/login").send({ email, password });
  }

  describe("POST /auth/login", () => {
    it("credenciales válidas -> 200 + accessToken + campos con rol", async () => {
      const res = await login("admin@test.com", "clave-correcta-123");
      expect(res.status).toBe(200);
      expect(typeof res.body.accessToken).toBe("string");
      expect(res.body.usuario.campos).toEqual([{ campoId: CAMPO_CODIGO, rol: "admin" }]);
    });

    it("contraseña incorrecta -> 401", async () => {
      await login("admin@test.com", "clave-que-no-es").expect(401);
    });

    it("email que no existe -> 401 (mismo mensaje que clave incorrecta, no delata cuentas)", async () => {
      const noExiste = await login("fantasma@test.com", "cualquiera");
      const claveMala = await login("admin@test.com", "cualquiera-mal");
      expect(noExiste.status).toBe(401);
      expect(noExiste.body.message).toBe(claveMala.body.message);
    });

    it("usuario inactivo -> 401 aunque la clave sea correcta", async () => {
      await login("inactivo@test.com", "clave-correcta-123").expect(401);
    });

    it("body inválido (sin password) -> 400, no 401", async () => {
      await request(app.getHttpServer()).post("/auth/login").send({ email: "admin@test.com" }).expect(400);
    });
  });

  describe("CampoAccessGuard con AUTH_ENFORCE=true", () => {
    it("sin token -> 401", async () => {
      await request(app.getHttpServer()).get(`/campos/${CAMPO_CODIGO}/bloques`).expect(401);
    });

    it("token de usuario sin acceso a este campo -> 403", async () => {
      const { body } = await login("sinacceso@test.com", "clave-correcta-123");
      await request(app.getHttpServer())
        .get(`/campos/${CAMPO_CODIGO}/bloques`)
        .set("Authorization", `Bearer ${body.accessToken}`)
        .expect(403);
    });

    it("token de usuario CON acceso -> 200", async () => {
      const { body } = await login("operador@test.com", "clave-correcta-123");
      await request(app.getHttpServer())
        .get(`/campos/${CAMPO_CODIGO}/bloques`)
        .set("Authorization", `Bearer ${body.accessToken}`)
        .expect(200);
    });

    it("token inválido/manipulado -> 401", async () => {
      await request(app.getHttpServer())
        .get(`/campos/${CAMPO_CODIGO}/bloques`)
        .set("Authorization", "Bearer esto-no-es-un-jwt-valido")
        .expect(401);
    });

    it("escritura sin JWT -> 401, no llega a tocar el store", async () => {
      await request(app.getHttpServer())
        .put(`/campos/${CAMPO_CODIGO}/riego/largo`)
        .send({ bloqueId: "6001P", proximo: "2026-09-20" })
        .expect(401);
    });

    it("admin y operador tienen roles distintos resueltos por el guard", async () => {
      const admin = (await login("admin@test.com", "clave-correcta-123")).body;
      const operador = (await login("operador@test.com", "clave-correcta-123")).body;
      expect(admin.usuario.campos[0].rol).toBe("admin");
      expect(operador.usuario.campos[0].rol).toBe("operador");
    });
  });

  describe("GET /auth/me", () => {
    it("sin token -> 401", async () => {
      await request(app.getHttpServer()).get("/auth/me").expect(401);
    });

    it("con token -> devuelve el usuario y sus campos", async () => {
      const { body } = await login("admin@test.com", "clave-correcta-123");
      const res = await request(app.getHttpServer())
        .get("/auth/me")
        .set("Authorization", `Bearer ${body.accessToken}`)
        .expect(200);
      expect(res.body.email).toBe("admin@test.com");
    });
  });
});
