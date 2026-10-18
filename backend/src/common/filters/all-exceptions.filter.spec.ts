import { BadRequestException, type ArgumentsHost } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { AllExceptionsFilter } from "./all-exceptions.filter";

function ejecutar(error: unknown) {
  let status = 0;
  let cuerpo: Record<string, unknown> = {};
  const res = { status: (s: number) => ((status = s), res), json: (b: Record<string, unknown>) => ((cuerpo = b), res) };
  const req = { headers: {}, method: "GET", url: "/x" };
  const host = { switchToHttp: () => ({ getResponse: () => res, getRequest: () => req }) } as unknown as ArgumentsHost;
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  new AllExceptionsFilter().catch(error, host);
  return { status, cuerpo };
}
const prisma = (code: string) => new Prisma.PrismaClientKnownRequestError("Can't reach database server at `db:5432` SELECT secreto", { code, clientVersion: "5" });

describe("AllExceptionsFilter", () => {
  beforeEach(() => jest.spyOn(require("@nestjs/common").Logger.prototype, "error").mockImplementation(() => undefined));
  afterEach(() => jest.restoreAllMocks());

  it.each(["P1001", "P1002", "P1008", "P1017", "P2024"])("base no disponible (%s) → 503 sin detalles internos", (code) => {
    const { status, cuerpo } = ejecutar(prisma(code));
    expect(status).toBe(503);
    expect(JSON.stringify(cuerpo)).not.toMatch(/db:5432|SELECT|secreto/);
  });

  it("no se puede conectar al arrancar la consulta (Initialization) → 503", () => {
    expect(ejecutar(new Prisma.PrismaClientInitializationError("no conecta a postgres://u:clave@db", "5")).status).toBe(503);
  });

  it("timeout de consulta de la base (UnknownRequest) → 503; otros UnknownRequest → 500", () => {
    expect(ejecutar(new Prisma.PrismaClientUnknownRequestError("canceling statement due to statement timeout", { clientVersion: "5" })).status).toBe(503);
    expect(ejecutar(new Prisma.PrismaClientUnknownRequestError("numeric field overflow", { clientVersion: "5" })).status).toBe(500);
  });

  it("choque de transacciones (P2034) → 409; único duplicado (P2002) → 409; no existe (P2025) → 404", () => {
    expect(ejecutar(prisma("P2034")).status).toBe(409);
    expect(ejecutar(prisma("P2002")).status).toBe(409);
    expect(ejecutar(prisma("P2025")).status).toBe(404);
  });

  it("MulterError: campo inesperado → 400; archivo grande → 413", () => {
    expect(ejecutar(Object.assign(new Error("Unexpected file field"), { name: "MulterError", code: "LIMIT_UNEXPECTED_FILE" })).status).toBe(400);
    expect(ejecutar(Object.assign(new Error("File too large"), { name: "MulterError", code: "LIMIT_FILE_SIZE" })).status).toBe(413);
  });

  it("error desconocido → 500 genérico, sin el mensaje real", () => {
    const { status, cuerpo } = ejecutar(new Error("clave=hunter2 en /app/src/x.ts"));
    expect(status).toBe(500);
    expect(JSON.stringify(cuerpo)).not.toMatch(/hunter2|\/app\//);
  });

  it("HttpException de validación conserva su 400 y mensajes", () => {
    const { status, cuerpo } = ejecutar(new BadRequestException(["campo x inválido"]));
    expect(status).toBe(400);
    expect(cuerpo.message).toEqual(["campo x inválido"]);
  });
});
