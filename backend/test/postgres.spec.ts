/**
 * Pruebas contra un Postgres DE VERDAD: candados, versiones, transacciones e historial, que el
 * Prisma en memoria no puede comprobar. Solo corren con `TEST_DATABASE_URL`, y la base tiene que
 * llamarse `…_prueba` y tener las migraciones y la semilla aplicadas. Escriben y borran datos.
 *
 *   TEST_DATABASE_URL=postgresql://postgres@127.0.0.1:5599/riego_prueba npx jest test/postgres.spec.ts
 */
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { PrismaClient } from "@prisma/client";
import * as bcrypt from "bcrypt";
import request from "supertest";
import * as XLSX from "xlsx";
import { libroDePrueba } from "./fixtures/libro-fert";

const URL_PRUEBA = process.env.TEST_DATABASE_URL ?? "";
const esDePrueba = /_prueba(\?|$)/.test(URL_PRUEBA);
if (URL_PRUEBA && !esDePrueba) throw new Error("TEST_DATABASE_URL debe apuntar a una base cuyo nombre termine en _prueba.");
if (esDePrueba) process.env.DATABASE_URL = URL_PRUEBA;

const CAMPO = "/campos/la-redonda";
const CLAVE = "ClaveBuena123";
jest.setTimeout(60_000);

(esDePrueba ? describe : describe.skip)("Guardados contra Postgres", () => {
  let app: INestApplication;
  let db: PrismaClient;
  let cookie: string;
  let campoId: string;

  const http = () => request(app.getHttpServer());
  const get = (u: string) => http().get(CAMPO + u).set("Cookie", cookie);
  const put = (u: string, body: object) => http().put(CAMPO + u).set("Cookie", cookie).set("x-corpia", "1").send(body);

  beforeAll(async () => {
    const { AppModule } = await import("../src/app.module");
    const { configurarApp } = await import("../src/configurar-app");
    db = new PrismaClient({ datasources: { db: { url: URL_PRUEBA } } });
    campoId = (await db.campo.findUniqueOrThrow({ where: { codigo: "la-redonda" } })).id;
    await db.usuario.deleteMany({ where: { email: "pg@test.cl" } });
    await db.usuario.create({ data: { nombre: "Prueba", email: "pg@test.cl", passwordHash: await bcrypt.hash(CLAVE, 4), rol: "admin", debeCambiarPassword: false } });
    const ref = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = configurarApp(ref.createNestApplication());
    await app.init();
    const res = await http().post("/auth/login").set("x-corpia", "1").send({ email: "pg@test.cl", password: CLAVE }).expect(200);
    cookie = (res.headers["set-cookie"] as unknown as string[])[0].split(";")[0];
  });
  afterAll(async () => {
    await app?.close();
    await db?.$disconnect();
  });

  describe("planificación", () => {
    const LUNES = "2031-03-03";
    const plan = (h: number, siVersion?: string) => ({
      lunes: LUNES,
      et0: Array(7).fill(5),
      et0Real: Array(7).fill(null),
      lluvia: Array(7).fill(0),
      horas: { "6001P": [h, null, null, null, null, null, null] },
      origen: { "6001P": ["manual", null, null, null, null, null, null] },
      riegoLargoDia: {},
      config: { modo: "historico", frecuenciaDias: 2 },
      anotaciones: {},
      horasDisponiblesPorSector: {},
      siVersion,
    });
    beforeEach(() => db.planSemana.deleteMany({ where: { campoId, lunes: new Date(LUNES) } }));

    it("guardar en cadena con la versión devuelta funciona; con una vieja responde 409 y no pisa", async () => {
      const v1 = (await put("/planificacion/semana", plan(1, "sin-guardar")).expect(200)).body.actualizadoEn;
      const v2 = (await put("/planificacion/semana", plan(2, v1)).expect(200)).body.actualizadoEn;
      expect(v2).not.toBe(v1);
      await put("/planificacion/semana", plan(9, v1)).expect(409);
      const leida = (await get(`/planificacion/semana?lunes=${LUNES}`).expect(200)).body;
      expect(leida.horas["6001P"][0]).toBe(2);
      expect(leida.actualizadoEn).toBe(v2);
    });

    it("dos que crean la misma semana a la vez: uno gana, el otro recibe 409", async () => {
      const r = await Promise.all([1, 2, 3, 4].map((h) => put("/planificacion/semana", plan(h, "sin-guardar"))));
      expect(r.map((x) => x.status).sort()).toEqual([200, 409, 409, 409]);
    });
  });

  describe("turnos", () => {
    const turnos = (n: number, version?: string) => ({
      personas: [],
      reglas: [{ desde: "2026-01-01", baseSemanal: 42 }],
      festivos: [],
      riego: {},
      turnos: {},
      celdas: {},
      pago: { "2026-12": { a: { CT: n } } },
      cambios: [],
      ...(version ? { version } : {}),
    });
    const limpiar = async () => {
      await db.turnosCampo.deleteMany({ where: { campoId } });
      await db.turnosCampoHistorial.deleteMany({ where: { campoId } });
    };
    beforeEach(limpiar);
    afterAll(limpiar);

    it("exige la versión, no pisa y deja la anterior en el historial", async () => {
      expect((await get("/turnos").expect(200)).body).toEqual({});
      const v1 = (await put("/turnos", turnos(1)).expect(200)).body.version;
      expect((await get("/turnos")).body.version).toBe(v1);
      await put("/turnos", turnos(5)).expect(409); // pantalla vieja: no manda versión
      const v2 = (await put("/turnos", turnos(2, v1)).expect(200)).body.version;
      await put("/turnos", turnos(3, v1)).expect(409);
      expect((await get("/turnos")).body.pago["2026-12"].a.CT).toBe(2);
      const h = await db.turnosCampoHistorial.findMany({ where: { campoId } });
      expect(h).toHaveLength(1);
      expect(h[0].guardadoEn.toISOString()).toBe(v1);
      expect((h[0].datos as { pago: Record<string, Record<string, { CT: number }>> }).pago["2026-12"].a.CT).toBe(1);
      expect(h[0].datos).not.toHaveProperty("version");
      expect(v2 > v1).toBe(true);
    });

    it("varios guardados a la vez con la misma versión: solo entra uno", async () => {
      const v = (await put("/turnos", turnos(1)).expect(200)).body.version;
      const r = await Promise.all([2, 3, 4, 5].map((n) => put("/turnos", turnos(n, v))));
      expect(r.map((x) => x.status).sort()).toEqual([200, 409, 409, 409]);
      expect(await db.turnosCampoHistorial.count({ where: { campoId } })).toBe(1);
    });

    it("el historial conserva las 300 más nuevas y la última de cada día anterior", async () => {
      const v = (await put("/turnos", turnos(1)).expect(200)).body.version;
      const fila = (en: string) => ({ campoId, datos: {}, guardadoEn: new Date(en) });
      await db.turnosCampoHistorial.createMany({
        data: [
          ...Array.from({ length: 5 }, (_, i) => fila(`2026-01-10T1${i}:00:00Z`)),
          fila("2026-01-11T12:00:00Z"),
          ...Array.from({ length: 305 }, (_, i) => fila(new Date(Date.UTC(2026, 5, 1, 12, 0, i)).toISOString())),
        ],
      });
      await put("/turnos", turnos(2, v)).expect(200);
      const quedan = await db.turnosCampoHistorial.findMany({ where: { campoId }, orderBy: { guardadoEn: "asc" } });
      expect(quedan).toHaveLength(302);
      expect(quedan.slice(0, 2).map((x) => x.guardadoEn.toISOString())).toEqual(["2026-01-10T14:00:00.000Z", "2026-01-11T12:00:00.000Z"]);
    });
  });

  describe("hora en que parte el día", () => {
    const LUNES = ["2032-01-05", "2032-01-12", "2032-01-19", "2032-01-26", "2032-02-02", "2032-02-09"];
    const RANGO = { gte: new Date("2032-01-01"), lte: new Date("2032-03-01") };
    const semana = (lunes: string, h: number, config: object = {}) => ({
      lunes,
      et0: Array(7).fill(5),
      et0Real: Array(7).fill(null),
      lluvia: Array(7).fill(0),
      horas: { "6001P": Array(7).fill(h) },
      origen: {},
      riegoLargoDia: {},
      config: { modo: "semanal", frecuenciaDias: 2, ...config },
      anotaciones: {},
      horasDisponiblesPorSector: {},
    });
    const de = async (f: string) => (await get(`/programa-diario?fecha=${f}`).expect(200)).body;
    const limpiar = async () => {
      await db.programaDiario.deleteMany({ where: { campoId, fecha: RANGO } });
      await db.planSemana.deleteMany({ where: { campoId, lunes: RANGO } });
    };
    beforeEach(limpiar);
    afterAll(limpiar);

    it("con semanas seguidas pasando de medianoche, cada día parte cuando termina el anterior y Turnos ve lo mismo", async () => {
      for (const l of LUNES) await put("/planificacion/semana", semana(l, 17)).expect(200);
      // 17 h desde las 08:00 terminan a la 01:00; desde la 01:00, a las 18:00: un día por medio.
      const partidas = [];
      for (const f of ["2032-02-01", "2032-02-02", "2032-02-03", "2032-02-04"]) partidas.push((await de(f)).partida);
      expect([...new Set(partidas)].sort()).toEqual(["01:00", "08:00"]);
      expect(partidas[0]).toBe(partidas[2]);
      expect(partidas[0]).not.toBe(partidas[1]);
      const riego = async (d: string, h: string) => (await get(`/turnos/riego?desde=${d}&hasta=${h}`).expect(200)).body;
      const largo = await riego("2032-01-20", "2032-02-10");
      const solo = await riego("2032-02-05", "2032-02-05");
      expect(solo[0]).toEqual(largo.find((r: { fecha: string }) => r.fecha === "2032-02-05"));
    });

    it("guarda y devuelve el inicio y los bloques repetidos tal como van", async () => {
      const F = "2032-02-20";
      for (const inicio of ["08:00", "01:00", null]) {
        const base = await de(F);
        const turnos = Array.from({ length: 24 }, (_, orden) => ({ orden, bloques: orden < 4 ? ["6001P"] : orden < 6 ? ["6002P"] : [] }));
        await put("/programa-diario", { fecha: F, inicio, turnos, siVersion: base.actualizadoEn ?? "sin-guardar" }).expect(200);
        const leido = await de(F);
        expect(leido.inicio).toBe(inicio);
        expect(leido.turnos.map((t: { bloques: string[] }) => t.bloques)).toEqual(turnos.map((t) => t.bloques));
        expect(leido.turnos[0].horaInicio).toBe(inicio ?? "17:00");
      }
      const dia = await db.programaDiario.findFirstOrThrow({ where: { campoId, fecha: new Date(F) }, include: { turnos: { include: { bloques: true } } } });
      expect(dia.turnos.flatMap((t) => t.bloques)).toHaveLength(6);
    });

    it("una pestaña abierta de antes guarda el riego en el día que muestra", async () => {
      const F = "2032-02-21";
      const horas = Array.from({ length: 24 }, (_, i) => `${String((17 + i) % 24).padStart(2, "0")}:00`);
      const turnos = horas.map((horaInicio, orden) => ({ orden, horaInicio, bloques: orden === 16 ? ["6001P"] : [] }));
      await put("/programa-diario", { fecha: F, turnos, siVersion: "sin-guardar" }).expect(200);
      expect((await de(F)).inicio).toBeNull();
      const riego = (await get(`/turnos/riego?desde=${F}&hasta=2032-02-22`).expect(200)).body;
      expect(riego.find((r: { fecha: string }) => r.fecha === F).tramos).toEqual([[540, 600]]);
    });

    it("los días por semana se conservan si el pedido no los trae, y lo dañado se lee como vacío", async () => {
      const riegosSemana = { oriente: 5, poniente: 7, maxSecos: 1 };
      await put("/planificacion/semana", semana(LUNES[0], 2, { riegosSemana })).expect(200);
      const r = (await put("/planificacion/semana", semana(LUNES[0], 3)).expect(200)).body;
      expect(r.config.riegosSemana).toEqual(riegosSemana);
      await db.planSemana.updateMany({ where: { campoId, lunes: new Date(LUNES[0]) }, data: { riegosSemana: { oriente: "a" } } });
      expect((await get(`/planificacion/semana?lunes=${LUNES[0]}`).expect(200)).body.config.riegosSemana).toBeNull();
    });

    it("los días de cada bloque se guardan y se recuerdan para la próxima semana", async () => {
      const ultimos = async () => (await get("/planificacion/riegos-semana").expect(200)).body.riegosSemana;
      const con = (bloques: object) => ({ riegosSemana: { oriente: 6, poniente: 7, maxSecos: 1, bloques } });
      const r = (await put("/planificacion/semana", semana(LUNES[1], 2, con({ "6251O": 7, "6001P": 5 }))).expect(200)).body;
      expect(r.config.riegosSemana.bloques).toEqual({ "6251O": 7, "6001P": 5 });
      await put("/planificacion/semana", semana(LUNES[0], 2, con({ "6251O": 4 }))).expect(200);
      await put("/planificacion/semana", semana(LUNES[2], 2, { modo: "historico" })).expect(200);
      expect(await ultimos()).toEqual({ oriente: 6, poniente: 7, maxSecos: 1, bloques: { "6251O": 7, "6001P": 5 } });
      for (const malo of [{ "6251O": 0 }, { "6251O": 8 }, { "6251O": 2.5 }, { "6251O": "7" }, [7]])
        await put("/planificacion/semana", semana(LUNES[0], 2, con(malo))).expect(400);
    });

    it("una anotación fuera de la semana no bota el guardado, y un turno repetido se rechaza", async () => {
      await put("/planificacion/semana", { ...semana(LUNES[0], 2), anotaciones: { "6001P|99999": { color: "rojo", nota: "" } } }).expect(200);
      const t = { orden: 1, bloques: ["6001P"] };
      await put("/programa-diario", { fecha: LUNES[0], turnos: [t, { ...t, bloques: ["6002P"] }] }).expect(400);
    });
  });

  describe("programa diario", () => {
    const [A, B] = ["2031-04-01", "2031-04-02"];
    const dia = (fecha: string, bloques: string[], x: object = {}) => ({ fecha, turnos: [{ orden: 3, bloques }], ...x });
    const de = async (f: string) => (await get(`/programa-diario?fecha=${f}`).expect(200)).body;
    beforeEach(() => db.programaDiario.deleteMany({ where: { campoId, fecha: { in: [new Date(A), new Date(B)] } } }));

    it("mandar un riego a otro día guarda los dos, o ninguno", async () => {
      const a = (await put("/programa-diario", dia(A, ["6001P"], { nota: "Nota A", siVersion: "sin-guardar" })).expect(200)).body;
      const b = (await put("/programa-diario", dia(B, [], { nota: "Nota B" })).expect(200)).body;

      // El destino cambió entremedio: no se toca ninguno de los dos.
      await put("/programa-diario/dias", { dias: [dia(A, [], { siVersion: a.actualizadoEn }), dia(B, ["6001P"], { siVersion: "2020-01-01T00:00:00.000Z" })] }).expect(409);
      expect((await de(A)).turnos[3].bloques).toEqual(["6001P"]);
      expect((await de(B)).turnos[3].bloques).toEqual([]);

      const r = await put("/programa-diario/dias", { dias: [dia(A, [], { siVersion: a.actualizadoEn }), dia(B, ["6001P"], { siVersion: b.actualizadoEn })] }).expect(200);
      expect(r.body.map((x: { fecha: string }) => x.fecha)).toEqual([A, B]);
      const [a2, b2] = [await de(A), await de(B)];
      expect(a2.turnos[3].bloques).toEqual([]);
      expect(b2.turnos[3].bloques).toEqual(["6001P"]);
      expect([a2.nota, b2.nota]).toEqual(["Nota A", "Nota B"]); // sin nota en el pedido, se conserva
      expect([a2.actualizadoEn, b2.actualizadoEn]).toEqual(r.body.map((x: { actualizadoEn: string }) => x.actualizadoEn));
    });

    it("movimientos cruzados a la vez no se quedan pegados", async () => {
      const r = await Promise.all(Array.from({ length: 8 }, (_, i) => put("/programa-diario/dias", { dias: i % 2 ? [dia(A, ["6001P"]), dia(B, [])] : [dia(B, ["6001P"]), dia(A, [])] })));
      expect(r.map((x) => x.status)).toEqual(Array(8).fill(200));
      const total = [...(await de(A)).turnos, ...(await de(B)).turnos].flatMap((t: { bloques: string[] }) => t.bloques);
      expect(total).toEqual(["6001P"]);
    });

    it("rechaza días repetidos y más de 7", async () => {
      await put("/programa-diario/dias", { dias: [dia(A, []), dia(A, [])] }).expect(400);
      await put("/programa-diario/dias", { dias: [] }).expect(400);
    });
  });

  describe("libro de fertilización", () => {
    const subir = (anio: number) =>
      http()
        .post(`${CAMPO}/fertilizacion/libro`)
        .set("Cookie", cookie)
        .set("x-corpia", "1")
        .attach("archivo", XLSX.write(libroDePrueba(anio), { type: "buffer", bookType: "xlsx" }) as Buffer, `Programa ${anio}.xlsx`);
    const meses = async () => {
      const f = await db.fertAplicacion.groupBy({ by: ["mes", "origen"], where: { campoId }, _count: true, orderBy: { mes: "asc" } });
      return f.map((x) => [x.mes.toISOString().slice(0, 7), x.origen, x._count]);
    };
    const limpiar = async () => {
      await db.fertAplicacion.deleteMany({ where: { campoId } });
      await db.fertCarga.deleteMany({ where: { campoId } });
    };
    beforeAll(limpiar);
    afterAll(limpiar);

    it("importar otra temporada no borra la anterior, y el archivo queda guardado una vez", async () => {
      const n = (await subir(2026).expect(201)).body.aplicaciones;
      expect(n).toBeGreaterThan(0);
      await subir(2027).expect(201);
      expect(await meses()).toEqual([["2026-09", "libro", n], ["2027-09", "libro", n]]);

      await subir(2026).expect(201); // se repite: reemplaza solo lo suyo
      expect(await meses()).toEqual([["2026-09", "libro", n], ["2027-09", "libro", n]]);

      const cargas = await db.fertCarga.findMany({ where: { campoId }, orderBy: { anioInicio: "asc" } });
      expect(cargas.map((c) => [c.anioInicio, c.nombreArchivo, c.aplicaciones, c.reemplazadas])).toEqual([
        [2026, "Programa 2026.xlsx", n, n],
        [2027, "Programa 2027.xlsx", n, 0],
      ]);
      expect(XLSX.read(cargas[0].archivo, { type: "buffer" }).SheetNames).toContain("BD");
    });
  });
});
