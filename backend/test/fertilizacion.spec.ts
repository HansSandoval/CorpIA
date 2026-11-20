import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import * as bcrypt from "bcrypt";
import * as XLSX from "xlsx";
import { AppModule } from "../src/app.module";
import { configurarApp } from "../src/configurar-app";
import { PrismaService } from "../src/prisma/prisma.service";
import { FUENTE_DATOS } from "../src/datos/fuente-datos";
import { FuenteExcel } from "../src/datos/fuente-excel";
import { CAMPO_CODIGO, PrismaFalso } from "./prisma-falso";

const BASE = "/campos/la-redonda/fertilizacion";
const CLAVE = "ClaveBuena123";

/** Un .xlsx válido como archivo, pero que no es el libro de fertilización. */
function xlsxAjeno(): Buffer {
  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet([["Tiempo Log", "Evento"], ["x", "y"]]), "tmp1");
  return XLSX.write(libro, { type: "buffer", bookType: "xlsx" }) as Buffer;
}

describe("Fertilización — permisos y validación (sin Postgres real)", () => {
  let app: INestApplication;
  const cookies: Record<string, string> = {};

  beforeAll(async () => {
    const db = new PrismaFalso();
    const hash = await bcrypt.hash(CLAVE, 4);
    for (const rol of ["admin", "general", "auditor"]) db.agregarUsuario({ email: `${rol}@test.cl`, passwordHash: hash, rol });
    db.agregarUsuario({ email: "campo@test.cl", passwordHash: hash, rol: "admin_campo" }, [CAMPO_CODIGO]);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(db)
      .overrideProvider(FUENTE_DATOS)
      .useValue(new FuenteExcel())
      .compile();
    app = configurarApp(moduleRef.createNestApplication());
    await app.init();
    for (const rol of ["admin", "general", "auditor", "campo"]) {
      const res = await request(app.getHttpServer()).post("/auth/login").set("x-corpia", "1").send({ email: `${rol}@test.cl`, password: CLAVE });
      cookies[rol] = (res.headers["set-cookie"] as unknown as string[])[0].split(";")[0];
    }
  });

  afterAll(() => app.close());

  const como = (rol: string) => {
    const srv = request(app.getHttpServer());
    const firmar = <T extends request.Test>(t: T) => t.set("Cookie", cookies[rol]).set("x-corpia", "1");
    return { put: (u: string) => firmar(srv.put(u)), post: (u: string) => firmar(srv.post(u)), del: (u: string) => firmar(srv.delete(u)) };
  };
  const aplicacion = (x: Record<string, unknown> = {}) => ({ bloqueId: "6001P", productoId: "p", fecha: "2026-11-20", dosis: 25, real: null, aplicadorId: null, ...x });

  it("sin sesión responde 401", async () => {
    await request(app.getHttpServer()).get(BASE).expect(401);
    await request(app.getHttpServer()).put(`${BASE}/aplicaciones`).set("x-corpia", "1").send({ aplicaciones: [] }).expect(401);
  });

  it("el auditor no escribe (403)", async () => {
    await como("auditor").put(`${BASE}/aplicaciones`).send({ aplicaciones: [aplicacion()] }).expect(403);
    await como("auditor").put(`${BASE}/programa`).send({ sector: "adulto", mes: "2026-11", productoId: "p", dosis: 1 }).expect(403);
  });

  it("importar el libro: solo administrador y administrador de campo", async () => {
    await como("general").post(`${BASE}/libro`).attach("archivo", xlsxAjeno(), "libro.xlsx").expect(403);
    await como("auditor").post(`${BASE}/libro`).attach("archivo", xlsxAjeno(), "libro.xlsx").expect(403);
  });

  it("importar algo que no es el libro responde 400 con el motivo", async () => {
    const res = await como("campo").post(`${BASE}/libro`).attach("archivo", xlsxAjeno(), "libro.xlsx").expect(400);
    expect(res.body.message).toMatch(/BD y PROGRAMA/);
    await como("admin").post(`${BASE}/libro`).attach("archivo", Buffer.from("no soy excel"), "libro.xlsx").expect(400);
    await como("admin").post(`${BASE}/libro`).expect(400);
  });

  it("aplicaciones: valida fecha, cantidades y tamaño de la lista", async () => {
    await como("admin").put(`${BASE}/aplicaciones`).send({ aplicaciones: [aplicacion({ fecha: "20-11-2026" })] }).expect(400);
    await como("admin").put(`${BASE}/aplicaciones`).send({ aplicaciones: [aplicacion({ dosis: -1 })] }).expect(400);
    await como("admin").put(`${BASE}/aplicaciones`).send({ aplicaciones: [aplicacion({ real: "mucho" })] }).expect(400);
    await como("admin").put(`${BASE}/aplicaciones`).send({ aplicaciones: Array.from({ length: 501 }, () => aplicacion()) }).expect(400);
    await como("admin").put(`${BASE}/aplicaciones`).send({ aplicaciones: [aplicacion()], extra: 1 }).expect(400);
  });

  it("programa: sector y mes válidos", async () => {
    await como("admin").put(`${BASE}/programa`).send({ sector: "otro", mes: "2026-11", productoId: "p", dosis: 1 }).expect(400);
    await como("admin").put(`${BASE}/programa`).send({ sector: "adulto", mes: "2026-13", productoId: "p", dosis: 1 }).expect(400);
  });

  it("ajustes: una sola lista, y cuentas enteras", async () => {
    await como("admin").put(`${BASE}/ajustes`).send({}).expect(400);
    await como("admin").put(`${BASE}/ajustes`).send({ aplicadores: [], cuentas: {} }).expect(400);
    await como("admin").put(`${BASE}/ajustes`).send({ cuentas: { "6001P": 19221.5 } }).expect(400);
    await como("admin").put(`${BASE}/ajustes`).send({ aplicadores: [{ id: "a-1", nombre: "", activo: true }] }).expect(400);
    await como("admin").put(`${BASE}/ajustes`).send({ productos: [{ id: "x", nombre: "Zinc", unidad: "ton" }] }).expect(400);
  });

  it("quitar una aplicación exige un id válido", async () => {
    await como("admin").del(`${BASE}/aplicaciones/no-es-uuid`).expect(400);
  });
});
