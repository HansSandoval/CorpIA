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

const RUTA = "/campos/la-redonda/riego/icc/cargas";
const CLAVE = "ClaveBuena123";

/** Un .xls válido como archivo, pero que no es el informe del ICC. */
function xlsAjeno(): Buffer {
  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, XLSX.utils.aoa_to_sheet([["Jornada", "Bloque"], ["2040-07-06", "6001P"]]), "Riego diario");
  return XLSX.write(libro, { type: "buffer", bookType: "biff8" }) as Buffer;
}

describe("Carga del informe ICC — permisos y validación del archivo (sin Postgres real)", () => {
  let app: INestApplication;
  const cookies: Record<string, string> = {};

  beforeAll(async () => {
    const db = new PrismaFalso();
    const hash = await bcrypt.hash(CLAVE, 4);
    for (const rol of ["admin", "general", "auditor"]) db.agregarUsuario({ email: `${rol}@test.cl`, passwordHash: hash, rol });
    // administrador de campo: uno con el campo asignado y otro sin él
    db.agregarUsuario({ email: "campo@test.cl", passwordHash: hash, rol: "admin_campo" }, [CAMPO_CODIGO]);
    db.agregarUsuario({ email: "otrocampo@test.cl", passwordHash: hash, rol: "admin_campo" }, []);
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(db)
      .overrideProvider(FUENTE_DATOS)
      .useValue(new FuenteExcel())
      .compile();
    app = configurarApp(moduleRef.createNestApplication());
    await app.init();
    for (const rol of ["admin", "general", "auditor", "campo", "otrocampo"]) {
      const res = await request(app.getHttpServer())
        .post("/auth/login")
        .set("x-corpia", "1")
        .send({ email: `${rol}@test.cl`, password: CLAVE });
      cookies[rol] = (res.headers["set-cookie"] as unknown as string[])[0].split(";")[0];
    }
  });

  afterAll(() => app.close());

  const subir = (rol: string, archivo?: Buffer, nombre = "informe.xls") => {
    const req = request(app.getHttpServer()).post(RUTA).set("Cookie", cookies[rol]).set("x-corpia", "1");
    return archivo ? req.attach("archivo", archivo, nombre) : req;
  };

  it("sin sesión responde 401", async () => {
    await request(app.getHttpServer()).post(RUTA).set("x-corpia", "1").expect(401);
    await request(app.getHttpServer()).get(RUTA).expect(401);
  });

  it("el auditor no puede subir (solo lectura)", async () => {
    await subir("auditor", xlsAjeno()).expect(403);
  });

  it("el rol general edita la planificación pero no puede subir informes", async () => {
    await subir("general", xlsAjeno()).expect(403);
  });

  it("un administrador de campo SIN este campo asignado no puede subir (403)", async () => {
    await subir("otrocampo", xlsAjeno()).expect(403);
  });

  it("un administrador de campo CON el campo asignado sí llega a validar el archivo (400, no 403)", async () => {
    const res = await subir("campo", xlsAjeno()).expect(400);
    expect(res.body.message).toMatch(/Tiempo Log/);
  });

  it("nadie puede deshacer una carga sin permiso (auditor y rol general, 403)", async () => {
    const id = "11111111-2222-3333-4444-555555555555";
    for (const rol of ["auditor", "general", "otrocampo"]) {
      await request(app.getHttpServer()).delete(`${RUTA}/${id}`).set("Cookie", cookies[rol]).set("x-corpia", "1").expect(403);
    }
  });

  it("el id de la carga debe ser un UUID (400, no llega a la base)", async () => {
    await request(app.getHttpServer()).delete(`${RUTA}/no-es-un-uuid`).set("Cookie", cookies.admin).set("x-corpia", "1").expect(400);
  });

  it("sin el header de la app (CSRF) la subida se rechaza aunque haya sesión", async () => {
    await request(app.getHttpServer()).post(RUTA).set("Cookie", cookies.admin).attach("archivo", xlsAjeno(), "informe.xls").expect(403);
  });

  it("un nombre de archivo con rutas o etiquetas no rompe nada", async () => {
    const res = await subir("admin", xlsAjeno(), "../../etc/<script>alert(1)</script>.xls");
    expect(res.status).toBe(400); // el contenido no es un informe: se rechaza antes de guardar nada
    expect(JSON.stringify(res.body)).not.toMatch(/etc\/|<script>/);
  });

  it("sin archivo responde 400", async () => {
    const res = await subir("admin").expect(400);
    expect(res.body.message).toMatch(/archivo/i);
  });

  it("un archivo que no es un Excel se rechaza con un mensaje claro", async () => {
    const res = await subir("admin", Buffer.from("esto es un texto cualquiera"), "informe.xls").expect(400);
    expect(res.body.message).toMatch(/no es un Excel/);
    const roto = await subir("admin", Buffer.from("PK\u0003\u0004 un zip roto"), "informe.xlsx").expect(400);
    expect(roto.body.message).toMatch(/no es un informe del ICC|No se pudo abrir/);
  });

  it("un .xls que no es el informe del ICC se rechaza", async () => {
    const res = await subir("admin", xlsAjeno()).expect(400);
    expect(res.body.message).toMatch(/Tiempo Log/);
  });

  it("un archivo más grande que el tope se rechaza", async () => {
    await subir("admin", Buffer.alloc(9 * 1024 * 1024, 1), "enorme.xls").expect(413);
  });
});
