import type { PrismaService } from "../prisma/prisma.service";
import { SimuladorRiegoService } from "./simulador-riego.service";

/** Prisma mínimo: cuántas integraciones ICC activas y cuántos registros reales del ICC hasta `hoy` hay. */
function prisma(integraciones: number, registrosIcc: (hasta: Date) => number): PrismaService {
  return {
    integracionCampo: { count: async () => integraciones },
    registroRiego: { findFirst: async (q: { where: { fecha: { lte: Date } } }) => (registrosIcc(q.where.fecha.lte) > 0 ? { bloqueId: "b" } : null) },
  } as unknown as PrismaService;
}

describe("SimuladorRiegoService.ventana", () => {
  const anterior = process.env.RIEGO_SIMULADO;
  beforeAll(() => (process.env.RIEGO_SIMULADO = "true"));
  afterAll(() => {
    if (anterior === undefined) delete process.env.RIEGO_SIMULADO;
    else process.env.RIEGO_SIMULADO = anterior;
  });

  it("sin datos reales del ICC se puede simular hasta ayer", async () => {
    const v = await new SimuladorRiegoService(prisma(0, () => 0)).ventana("la-redonda", "2026-10-09");
    expect(v).toEqual({ desde: "2026-04-12", hasta: "2026-10-08" });
  });

  it("con un informe del ICC cargado, el simulado desaparece del campo", async () => {
    expect(await new SimuladorRiegoService(prisma(0, () => 12)).ventana("la-redonda", "2026-10-09")).toBeNull();
  });

  it("con la integración del ICC activa, también", async () => {
    expect(await new SimuladorRiegoService(prisma(1, () => 0)).ventana("la-redonda", "2026-10-09")).toBeNull();
  });

  it("solo cuenta riego real hasta hoy: datos con fecha futura no lo apagan", async () => {
    // Registros del ICC fechados en 2040 (pruebas): ninguno es <= hoy.
    const soloFuturos = (hasta: Date) => (hasta >= new Date("2040-07-06T00:00:00Z") ? 14 : 0);
    expect(await new SimuladorRiegoService(prisma(0, soloFuturos)).ventana("la-redonda", "2026-10-09")).not.toBeNull();
  });

  describe("recuerdo de la respuesta", () => {
    /** Prisma que cuenta cuántas veces se le pregunta, y cuyo contenido se puede cambiar. */
    function conContador() {
      const estado = { hayRiego: false, consultas: 0 };
      const p = {
        integracionCampo: { count: async () => 0 },
        registroRiego: {
          findFirst: async () => {
            estado.consultas += 1;
            return estado.hayRiego ? { bloqueId: "b" } : null;
          },
        },
      } as unknown as PrismaService;
      return { estado, servicio: new SimuladorRiegoService(p) };
    }

    it("la misma pregunta no vuelve a la base cada vez", async () => {
      const { estado, servicio } = conContador();
      for (let i = 0; i < 5; i++) await servicio.ventana("la-redonda", "2026-10-09");
      expect(estado.consultas).toBe(1);
    });

    it("al cargar un informe (invalidar) se entera enseguida y apaga el simulado", async () => {
      const { estado, servicio } = conContador();
      expect(await servicio.ventana("la-redonda", "2026-10-09")).not.toBeNull();
      estado.hayRiego = true;
      expect(await servicio.ventana("la-redonda", "2026-10-09")).not.toBeNull(); // todavía recuerda
      servicio.invalidar("la-redonda");
      expect(await servicio.ventana("la-redonda", "2026-10-09")).toBeNull();
    });

    it("cada campo tiene su propio recuerdo", async () => {
      const { estado, servicio } = conContador();
      await servicio.ventana("campo-a", "2026-10-09");
      estado.hayRiego = true;
      expect(await servicio.ventana("campo-b", "2026-10-09")).toBeNull();
      servicio.invalidar("campo-a");
      expect(estado.consultas).toBe(2);
    });
  });
});
