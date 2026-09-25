import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { configurarApp } from "../src/configurar-app";
import { PrismaService } from "../src/prisma/prisma.service";
import { FUENTE_DATOS } from "../src/datos/fuente-datos";
import { FuenteExcel } from "../src/datos/fuente-excel";
import * as bcrypt from "bcrypt";
import { PrismaFalso } from "./prisma-falso";

const CAMPO = "la-redonda";
const BLOQUE_REAL = "6001P";

function planValido(overrides: Record<string, unknown> = {}) {
  return {
    lunes: "2026-09-07",
    et0: [2, 2, 2, 2, 2, 2, 2],
    et0Real: [null, null, null, null, null, null, null],
    lluvia: [0, 0, 0, 0, 0, 0, 0],
    horas: {},
    origen: {},
    riegoLargoDia: {},
    config: { modo: "historico", frecuenciaDias: 2 },
    anotaciones: {},
    horasDisponiblesPorSector: {},
    ...overrides,
  };
}

describe("HTTP (e2e-lite) — validación de DTOs, logueado como admin, sin Postgres real", () => {
  let app: INestApplication;
  let cookie: string;

  beforeAll(async () => {
    const db = new PrismaFalso();
    db.agregarUsuario({ email: "admin@test.cl", passwordHash: await bcrypt.hash("ClaveBuena123", 4), rol: "admin" });
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(db)
      .overrideProvider(FUENTE_DATOS)
      .useValue(new FuenteExcel())
      .compile();
    app = configurarApp(moduleRef.createNestApplication());
    await app.init();
    const res = await request(app.getHttpServer())
      .post("/auth/login")
      .set("x-corpia", "1")
      .send({ email: "admin@test.cl", password: "ClaveBuena123" });
    cookie = (res.headers["set-cookie"] as unknown as string[])[0].split(";")[0];
  });

  /** Request autenticado (cookie de sesión + header anti-CSRF). */
  const api = () => {
    const srv = request(app.getHttpServer());
    const firmar = <T extends request.Test>(t: T) => t.set("Cookie", cookie).set("x-corpia", "1");
    return {
      get: (u: string) => firmar(srv.get(u)),
      put: (u: string) => firmar(srv.put(u)),
      post: (u: string) => firmar(srv.post(u)),
    };
  };

  afterAll(async () => {
    await app.close();
  });

  describe("CampoAccessGuard", () => {
    it("404 en un campo que no existe", async () => {
      await api().get("/campos/no-existe-este-campo/bloques").expect(404);
    });

    it("200 en el campo real", async () => {
      await api().get(`/campos/${CAMPO}/bloques`).expect(200);
    });
  });

  describe("PlanSemanaInputDto — PUT planificacion/semana", () => {
    it("400 si falta un campo obligatorio", async () => {
      const { config: _config, ...sinConfig } = planValido();
      const res = await api()
        .put(`/campos/${CAMPO}/planificacion/semana`)
        .send(sinConfig)
        .expect(400);
      expect(res.body.error).toBe("Bad Request");
    });

    it("400 si `lunes` no es una fecha válida", async () => {
      await api()
        .put(`/campos/${CAMPO}/planificacion/semana`)
        .send(planValido({ lunes: "07-09-2026" }))
        .expect(400);
    });

    it("400 si un array de 7 posiciones viene con otro largo", async () => {
      await api()
        .put(`/campos/${CAMPO}/planificacion/semana`)
        .send(planValido({ et0: [1, 2, 3] }))
        .expect(400);
    });

    it("400 si `origen` trae un valor fuera de auto|manual|null", async () => {
      await api()
        .put(`/campos/${CAMPO}/planificacion/semana`)
        .send(planValido({ origen: { [BLOQUE_REAL]: ["inventado", null, null, null, null, null, null] } }))
        .expect(400);
    });

    it("400 si el body trae un campo que no existe en el DTO (forbidNonWhitelisted)", async () => {
      await api()
        .put(`/campos/${CAMPO}/planificacion/semana`)
        .send(planValido({ campoQueNoExiste: "hola" }))
        .expect(400);
    });

    it("400 si `horas` trae un código de bloque que no es de este campo (antes se descartaba en silencio)", async () => {
      const res = await api()
        .put(`/campos/${CAMPO}/planificacion/semana`)
        .send(planValido({ horas: { "bloque-inventado-xyz": [2, null, null, null, null, null, null] } }))
        .expect(400);
      expect(res.body.message).toContain("bloque-inventado-xyz");
    });

    it("200 con un body válido (incluye un bloque real del campo)", async () => {
      await api()
        .put(`/campos/${CAMPO}/planificacion/semana`)
        .send(planValido({ horas: { [BLOQUE_REAL]: [2, null, null, null, null, null, null] } }))
        .expect(200);
    });
  });

  describe("ProgramaDiarioAutoRequestDto — POST programa-diario/auto", () => {
    it("400 con fecha inválida", async () => {
      await api()
        .post(`/campos/${CAMPO}/programa-diario/auto`)
        .send({ fecha: "no-es-fecha", bloquesPorSector: {} })
        .expect(400);
    });

    it("201 con body válido (default de Nest para @Post sin @HttpCode)", async () => {
      await api()
        .post(`/campos/${CAMPO}/programa-diario/auto`)
        .send({ fecha: "2026-09-11", bloquesPorSector: { "600": [BLOQUE_REAL] } })
        .expect(201);
    });
  });

  describe("RiegoLargoInputDto — PUT riego/largo", () => {
    it("400 sin bloqueId", async () => {
      await api()
        .put(`/campos/${CAMPO}/riego/largo`)
        .send({ proximo: "2026-09-20" })
        .expect(400);
    });

    it("404 si el bloqueId no pertenece al campo (antes devolvía 200 sin cambiar nada)", async () => {
      await api()
        .put(`/campos/${CAMPO}/riego/largo`)
        .send({ bloqueId: "bloque-que-no-existe", proximo: "2026-09-20" })
        .expect(404);
    });
  });
});
