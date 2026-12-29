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

  describe("Programa diario — horas editables por turno", () => {
    const FECHA = "2040-03-05";
    const url = `/campos/${CAMPO}/programa-diario`;

    it("un día sin guardar parte con 24 turnos en hora exacta", async () => {
      const res = await api().get(`${url}?fecha=${FECHA}`).expect(200);
      expect(res.body.turnos).toHaveLength(24);
      expect(res.body.turnos[0].horaInicio).toBe("08:00");
      expect(res.body).toMatchObject({ inicio: "08:00", partida: "08:00", guardado: false });
      expect(res.body.turnos.every((t: { horaInicio: string }) => t.horaInicio.endsWith(":00"))).toBe(true);
    });

    it("guarda la hora cambiada de un turno (también vacío) y lo devuelve en orden de hora", async () => {
      const turnos = [
        { orden: 15, horaInicio: "23:15", bloques: [BLOQUE_REAL] },
        { orden: 16, horaInicio: "00:40", bloques: [] },
      ];
      const put = await api().put(url).send({ fecha: FECHA, turnos }).expect(200);
      const horas = put.body.turnos.map((t: { horaInicio: string }) => t.horaInicio);
      expect(horas).toHaveLength(24);
      expect(horas[15]).toBe("23:15");
      expect(horas[16]).toBe("00:40");
      expect(put.body.turnos[15].bloques).toEqual([BLOQUE_REAL]);

      const get = await api().get(`${url}?fecha=${FECHA}`).expect(200);
      expect(get.body.turnos[15]).toMatchObject({ horaInicio: "23:15", bloques: [BLOQUE_REAL] });
      expect(get.body.turnos[16]).toMatchObject({ horaInicio: "00:40", bloques: [] });
    });

    it("un turno sin hora en el pedido conserva la que ya tenía el día", async () => {
      await api().put(url).send({ fecha: FECHA, turnos: [{ orden: 15, bloques: [BLOQUE_REAL] }] }).expect(200);
      const get = await api().get(`${url}?fecha=${FECHA}`).expect(200);
      expect(get.body.turnos[15].horaInicio).toBe("23:15");
    });

    it("400 con una hora mal escrita o repetida", async () => {
      await api().put(url).send({ fecha: FECHA, turnos: [{ orden: 0, horaInicio: "8:00", bloques: [] }] }).expect(400);
      await api().put(url).send({ fecha: FECHA, turnos: [{ orden: 0, horaInicio: "18:00", bloques: [] }] }).expect(400);
    });

    it("el automático usa las horas que se le pasan", async () => {
      const horas = Array.from({ length: 24 }, (_, i) => `${String((17 + i) % 24).padStart(2, "0")}:00`);
      horas[0] = "09:15";
      const res = await api()
        .post(`${url}/auto`)
        .send({ fecha: FECHA, bloquesPorSector: { "600": [BLOQUE_REAL] }, horas })
        .expect(201);
      expect(res.body.turnos[0].bloques).toEqual([BLOQUE_REAL]);
    });

    it("el automático repite el bloque las horas que riega, y rechaza horas que no existen", async () => {
      const pedido = (h: unknown) => api().post(`${url}/auto`).send({ fecha: FECHA, bloquesPorSector: { "600": [BLOQUE_REAL] }, horasPorBloque: { [BLOQUE_REAL]: h } });
      const res = await pedido(2.5).expect(201);
      expect(res.body.turnos.filter((t: { bloques: string[] }) => t.bloques.length).map((t: { orden: number }) => t.orden)).toEqual([0, 1]);
      for (const h of [-1, 25, "2", null]) await pedido(h).expect(400);
    });

    it("la hora de inicio se guarda con el día; una mal escrita es 400", async () => {
      const F = "2040-03-20";
      await api().put(url).send({ fecha: F, inicio: "01:00", turnos: [{ orden: 0, bloques: [BLOQUE_REAL] }] }).expect(200);
      const get = await api().get(`${url}?fecha=${F}`).expect(200);
      expect(get.body.inicio).toBe("01:00");
      expect(get.body.turnos[0]).toMatchObject({ horaInicio: "01:00", bloques: [BLOQUE_REAL] });
      await api().put(url).send({ fecha: F, inicio: "1:00", turnos: [] }).expect(400);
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

  describe("Resumen ejecutivo y tendencia", () => {
    it("GET resumen/ejecutivo arma las secciones riego y clima", async () => {
      const res = await api().get(`/campos/${CAMPO}/resumen/ejecutivo?lunes=2026-05-04`).expect(200);
      expect(res.body.periodo).toMatchObject({ lunes: "2026-05-04", hasta: "2026-05-10", numero: 19 });
      expect(res.body.secciones.map((s: { id: string }) => s.id)).toEqual(["riego", "clima"]);
      const riego = res.body.secciones[0];
      expect(riego.kpis.length).toBeGreaterThanOrEqual(5);
      expect(riego.datos.indicadores).toHaveProperty("cumplimientoPct");
    });

    it("GET riego/tendencia valida el número de semanas", async () => {
      await api().get(`/campos/${CAMPO}/riego/tendencia?semanas=40`).expect(400);
      const res = await api().get(`/campos/${CAMPO}/riego/tendencia?semanas=4&lunes=2026-05-04`).expect(200);
      expect(res.body.map((s: { lunes: string }) => s.lunes)).toEqual(["2026-04-13", "2026-04-20", "2026-04-27", "2026-05-04"]);
    });

    it("GET riego/comparacion trae indicadores", async () => {
      const res = await api().get(`/campos/${CAMPO}/riego/comparacion?desde=2026-05-04&hasta=2026-05-10`).expect(200);
      expect(res.body.indicadores).toHaveProperty("porSector");
      expect(typeof res.body.simulado).toBe("boolean");
    });

    it("POST enviar: 400 con correos inválidos o demasiados destinatarios", async () => {
      const url = `/campos/${CAMPO}/resumen/ejecutivo/enviar`;
      await api().post(url).send({ destinatarios: [] }).expect(400);
      await api().post(url).send({ destinatarios: ["no-es-correo"] }).expect(400);
      await api()
        .post(url)
        .send({ destinatarios: Array.from({ length: 11 }, (_, i) => `p${i}@test.cl`) })
        .expect(400);
    });

    it("POST enviar: 200; sin SMTP informa que no se envió", async () => {
      const res = await api()
        .post(`/campos/${CAMPO}/resumen/ejecutivo/enviar`)
        .send({ destinatarios: ["Admin@Test.cl", "admin@test.cl"] })
        .expect(200);
      expect(res.body).toEqual({ enviados: 0, smtpConfigurado: false });
    });
  });

  describe("Salud (monitoreo, sin sesión)", () => {
    it("responde 503 sin base y no revela detalles internos", async () => {
      const res = await request(app.getHttpServer()).get("/salud").expect(503);
      expect(JSON.stringify(res.body)).not.toMatch(/prisma|sin base real|stack|DATABASE/i);
    });
  });
});
