import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import * as bcrypt from "bcrypt";
import { AppModule } from "../src/app.module";
import { configurarApp } from "../src/configurar-app";
import { PrismaService } from "../src/prisma/prisma.service";
import { FUENTE_DATOS } from "../src/datos/fuente-datos";
import { FuenteExcel } from "../src/datos/fuente-excel";
import { MAX_CAMBIOS } from "../src/turnos/turnos.logic";
import { PrismaFalso } from "./prisma-falso";

const BASE = "/campos/la-redonda/turnos";
const CLAVE = "ClaveBuena123";

const datos = (x: Record<string, unknown> = {}) => ({
  personas: [{ id: "a", nombre: "Ana", rotacion: true, desde: null, hasta: null, afp: 0.18, movTurno: 0, movTurnoFijo: 15000, movHelada: 0, ausencias: [] }],
  reglas: [{ desde: "2026-01-01", jornadaInicio: "08:00", baseSemanal: 42 }],
  festivos: [{ fecha: "2026-12-08", nombre: "Inmaculada Concepción" }],
  riego: { "2026-12-01": { inicio: 510, fin: 1260 }, "2026-12-02": null },
  turnos: { "2026-12-01": { tarde: ["a"] } },
  celdas: { "a|2026-12-01": { he: 1 } },
  pago: { "2026-12": { a: { CT: 2, DN: "bono" } } },
  cambios: [{ en: "2026-12-10T10:00:00Z", por: "Ana", que: "algo" }],
  publicado: { "2026-12-01": { noche: [], dia: [], tarde: ["a"] } },
  propuesta: { "2026-12-02": { tarde: ["a"] } },
  ...x,
});

describe("Turnos — permisos, validación y riego (sin Postgres real)", () => {
  let app: INestApplication;
  const cookies: Record<string, string> = {};

  beforeAll(async () => {
    const db = new PrismaFalso();
    const hash = await bcrypt.hash(CLAVE, 4);
    for (const rol of ["admin", "auditor"]) db.agregarUsuario({ email: `${rol}@test.cl`, passwordHash: hash, rol });
    db.agregarUsuario({ email: "otro@test.cl", passwordHash: hash, rol: "admin_campo" }, []);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(db)
      .overrideProvider(FUENTE_DATOS)
      .useValue(new FuenteExcel())
      .compile();
    app = configurarApp(moduleRef.createNestApplication());
    await app.init();
    for (const rol of ["admin", "auditor", "otro"]) {
      const res = await request(app.getHttpServer()).post("/auth/login").set("x-corpia", "1").send({ email: `${rol}@test.cl`, password: CLAVE });
      cookies[rol] = (res.headers["set-cookie"] as unknown as string[])[0].split(";")[0];
    }
  });

  afterAll(() => app.close());

  const como = (rol: string) => {
    const srv = request(app.getHttpServer());
    return {
      get: (u: string) => srv.get(u).set("Cookie", cookies[rol]),
      put: (u: string) => srv.put(u).set("Cookie", cookies[rol]).set("x-corpia", "1"),
    };
  };

  it("sin sesión responde 401", async () => {
    await request(app.getHttpServer()).get(BASE).expect(401);
    await request(app.getHttpServer()).put(BASE).set("x-corpia", "1").send(datos()).expect(401);
  });

  it("sin nada guardado devuelve vacío", async () => {
    const res = await como("auditor").get(BASE).expect(200);
    expect(res.body).toEqual({});
  });

  it("cualquier rol guarda: también auditor y administrador de otro campo", async () => {
    await como("auditor").put(BASE).send(datos()).expect(200);
    const { version } = (await como("otro").get(BASE).expect(200)).body;
    await como("otro").put(BASE).send(datos({ version })).expect(200);
    const res = await como("admin").get(BASE).expect(200);
    expect(res.body.personas[0].movTurnoFijo).toBe(15000);
    expect(res.body.publicado["2026-12-01"].tarde).toEqual(["a"]);
  });

  it("no deja pisar lo que otro guardó después (409), ni guardar desde una pantalla sin versión", async () => {
    const { version } = (await como("admin").get(BASE).expect(200)).body;
    const res = await como("admin").put(BASE).send(datos({ version })).expect(200);
    expect(res.body.version).not.toBe(version);
    await como("auditor").put(BASE).send(datos({ version, turnos: {} })).expect(409);
    await como("auditor").put(BASE).send(datos({ turnos: {} })).expect(409);
    await como("auditor").put(BASE).send(datos({ version: 5 })).expect(400);
    expect((await como("admin").get(BASE)).body.turnos["2026-12-01"].tarde).toEqual(["a"]);
  });

  it("rechaza datos con forma rota (400)", async () => {
    await como("admin").put(BASE).send(datos({ personas: "x" })).expect(400);
    await como("admin").put(BASE).send(datos({ extra: 1 })).expect(400);
    await como("admin").put(BASE).send(datos({ riego: { "2026-12-01": { inicio: 900, fin: 100 } } })).expect(400);
    await como("admin").put(BASE).send(datos({ turnos: { "2026-12-01": { siesta: ["a"] } } })).expect(400);
    await como("admin").put(BASE).send(datos({ pago: { "2026-12": { a: { ZZ: 1 } } } })).expect(400);
    await como("admin").put(BASE).send(datos({ reglas: [] })).expect(400);
  });

  it("acepta un año de historial (más de 100 KB) y recorta los cambios", async () => {
    const cambios = Array.from({ length: 900 }, (_, i) => ({ en: "2026-12-10T10:00:00Z", por: "Persona de prueba", que: `cambio ${i} `.padEnd(200, "x") }));
    const { version } = (await como("admin").get(BASE).expect(200)).body;
    const res = await como("admin").put(BASE).send(datos({ cambios, version })).expect(200);
    expect(res.body.cambios).toHaveLength(MAX_CAMBIOS);
    expect(res.body.cambios[0].que).toMatch(/^cambio 0 /);
  });

  it("riego: arma el día calendario desde la programación diaria y valida el rango", async () => {
    const [bloque] = (await como("admin").get(BASE.replace("/turnos", "/bloques")).expect(200)).body;
    const turnos = [{ orden: 1, bloques: [bloque.codigo] }, { orden: 13, bloques: [bloque.codigo] }];
    await como("admin").put(BASE.replace("/turnos", "/programa-diario")).send({ fecha: "2026-12-02", inicio: "08:00", turnos }).expect(200);
    await como("admin").put(BASE.replace("/turnos", "/programa-diario")).send({ fecha: "2026-12-03", inicio: "08:00", turnos: [{ orden: 16, bloques: [bloque.codigo] }] }).expect(200);
    const res = await como("auditor").get(`${BASE}/riego`).query({ desde: "2026-12-01", hasta: "2026-12-31" }).expect(200);
    expect(res.body).toEqual([
      { fecha: "2026-12-02", tramos: [[540, 600], [1260, 1320]], origen: "programa" },
      { fecha: "2026-12-04", tramos: [[0, 60]], origen: "programa" }, // las 00:00 del programa del 3
    ]);
    await como("auditor").get(`${BASE}/riego`).query({ desde: "2026-12-31", hasta: "2026-12-01" }).expect(400);
    await como("auditor").get(`${BASE}/riego`).query({ desde: "2020-01-01", hasta: "2026-12-01" }).expect(400);
    await como("auditor").get(`${BASE}/riego`).query({ desde: "ayer", hasta: "2026-12-01" }).expect(400);
  });
});
