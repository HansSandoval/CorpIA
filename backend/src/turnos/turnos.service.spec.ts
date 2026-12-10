import { TurnosService } from "./turnos.service";
import { riegoParaTurnos } from "./turnos.logic";

const bloque = (codigo: string, sector: string, caudalLs = 40) => ({ codigo, sector, caudalLs }) as never;

/** Semana del lunes 2026-12-07: B1 y B2 (sectores distintos) riegan el martes 8; nada más. */
function servicio(guardados: unknown[] = []) {
  const prisma = {
    campo: { findUnique: async () => ({ id: "uuid" }) },
    programaDiario: { findMany: async () => guardados },
  };
  const fuente = { bloques: async () => [bloque("B1", "S1"), bloque("B2", "S2"), bloque("B3", "S1")] };
  const dias = Array.from({ length: 7 }, (_, i) => `2026-12-${String(7 + i).padStart(2, "0")}`);
  const plan = {
    planSemana: async (_c: string, lunes: string) =>
      lunes === "2026-12-07"
        ? { dias, horas: { B1: [0, 2, 0, 0, 0, 0, 0], B2: [0, 1.5, 0, 0, 0, 0, 0], B3: [0, 0, 0, 0, 0, 0, 0] } }
        : { dias: [], horas: {} },
  };
  return new TurnosService(prisma as never, fuente as never, plan as never);
}

describe("Turnos — riego por día", () => {
  it("sin programación guardada usa el automático de la planificación", async () => {
    const r = await servicio().riego("la-redonda", "2026-12-07", "2026-12-13");
    // B1 y B2 van juntos (82 L/s máx.) en el primer turno conveniente: 08:00 del martes.
    expect(r).toEqual([{ fecha: "2026-12-08", tramos: [[480, 540]], origen: "planificacion" }]);
  });

  it("un día con programación guardada manda sobre la planificación", async () => {
    const guardado = { fecha: new Date("2026-12-08T00:00:00Z"), turnos: [{ horaInicio: "02:00", _count: { bloques: 1 } }] };
    const r = await servicio([guardado]).riego("la-redonda", "2026-12-07", "2026-12-13");
    expect(r).toEqual([{ fecha: "2026-12-08", tramos: [[120, 180]], origen: "programa" }]);
  });

  it("lo que parte a las 17:00 o después es del día anterior", () => {
    const r = riegoParaTurnos(
      [{ fecha: "2026-12-09", origen: "planificacion", turnos: [{ horaInicio: "18:00", bloques: 2 }, { horaInicio: "09:00", bloques: 1 }, { horaInicio: "10:00", bloques: 0 }] }],
      "2026-12-01",
      "2026-12-31",
    );
    expect(r).toEqual([
      { fecha: "2026-12-08", tramos: [[1080, 1140]], origen: "planificacion" },
      { fecha: "2026-12-09", tramos: [[540, 600]], origen: "planificacion" },
    ]);
  });
});
