import { Logger } from "@nestjs/common";
import type { PrismaService } from "../prisma/prisma.service";

/** Prisma falso cuya conexión se puede tumbar y levantar a voluntad. */
function prismaCaido(): { prisma: PrismaService; caido: { v: boolean }; llamadas: { n: number } } {
  const caido = { v: true };
  const llamadas = { n: 0 };
  const prisma = {
    $queryRaw: async () => {
      llamadas.n++;
      if (caido.v) throw new Error("conexión rechazada");
      return [{ "?column?": 1 }];
    },
  } as unknown as PrismaService;
  return { prisma, caido, llamadas };
}

const log = new Logger("test");

/** Carga el módulo con un NODE_ENV dado (ARCHIVO_PERMITIDO se fija al cargar). */
function cargar(nodeEnv: string) {
  const previo = process.env.NODE_ENV;
  process.env.NODE_ENV = nodeEnv;
  let mod!: typeof import("./persistencia");
  jest.isolateModules(() => {
    mod = require("./persistencia");
  });
  process.env.NODE_ENV = previo;
  return mod;
}

describe("persistencia: Postgres o archivo", () => {
  afterEach(() => jest.restoreAllMocks());

  describe("en producción", () => {
    it("sin base responde 503 y no guarda en archivo", async () => {
      const m = cargar("production");
      const { prisma } = prismaCaido();
      const estado = m.nuevoEstadoPostgres();
      await expect(m.postgresDisponible(prisma, estado, log, "Planificación")).rejects.toMatchObject({ status: 503 });
    });

    it("un fallo no queda recordado: al volver la base, se usa de inmediato", async () => {
      const m = cargar("production");
      const { prisma, caido } = prismaCaido();
      const estado = m.nuevoEstadoPostgres();
      await expect(m.postgresDisponible(prisma, estado, log, "x")).rejects.toThrow();
      caido.v = false;
      await expect(m.postgresDisponible(prisma, estado, log, "x")).resolves.toBe(true);
    });

    it("un chequeo exitoso se reutiliza unos segundos (no una consulta por operación)", async () => {
      const m = cargar("production");
      const { prisma, caido, llamadas } = prismaCaido();
      caido.v = false;
      const estado = m.nuevoEstadoPostgres();
      await m.postgresDisponible(prisma, estado, log, "x");
      await m.postgresDisponible(prisma, estado, log, "x");
      await m.postgresDisponible(prisma, estado, log, "x");
      expect(llamadas.n).toBe(1);
    });
  });

  describe("en desarrollo", () => {
    it("sin base cae a archivo (false) y lo avisa una sola vez", async () => {
      const m = cargar("development");
      const { prisma } = prismaCaido();
      const estado = m.nuevoEstadoPostgres();
      const warn = jest.spyOn(log, "warn").mockImplementation(() => undefined);
      expect(await m.postgresDisponible(prisma, estado, log, "x")).toBe(false);
      expect(await m.postgresDisponible(prisma, estado, log, "x")).toBe(false);
      expect(warn).toHaveBeenCalledTimes(1);
    });

    it("vuelve a Postgres en cuanto la base responde (no se queda pegado en archivo)", async () => {
      const m = cargar("development");
      const { prisma, caido } = prismaCaido();
      const estado = m.nuevoEstadoPostgres();
      jest.spyOn(log, "warn").mockImplementation(() => undefined);
      expect(await m.postgresDisponible(prisma, estado, log, "x")).toBe(false);
      caido.v = false;
      expect(await m.postgresDisponible(prisma, estado, log, "x")).toBe(true);
    });
  });
});
