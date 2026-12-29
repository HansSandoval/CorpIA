import { TurnosService } from "./turnos.service";
import { riegoParaTurnos } from "./turnos.logic";
import { ProgramaDiarioService } from "../programa-diario/programa-diario.service";

const bloque = (codigo: string, sector: string, caudalLs = 40) => ({ codigo, sector, caudalLs }) as never;

/** Semana del lunes 2026-12-07: B1 y B2 (sectores distintos) riegan el martes 8; nada más. */
function servicio(guardados: { fecha: string; inicio: string | null; horasConRiego: string[] }[] = []) {
  const prisma = {
    campo: { findUnique: async () => ({ id: "uuid" }) },
  };
  const store = {
    leerRango: async () => new Map(guardados.map((g) => [g.fecha, g])),
  };
  const fuente = { bloques: async () => [bloque("B1", "S1"), bloque("B2", "S2"), bloque("B3", "S1")] };
  const dias = Array.from({ length: 7 }, (_, i) => `2026-12-${String(7 + i).padStart(2, "0")}`);
  const plan = {
    planSemana: async (_c: string, lunes: string) =>
      lunes === "2026-12-07"
        ? { dias, horas: { B1: [0, 2, 0, 0, 0, 0, 0], B2: [0, 1.5, 0, 0, 0, 0, 0], B3: [0, 0, 0, 0, 0, 0, 0] } }
        : { dias: [], horas: {} },
  };
  return new TurnosService(prisma as never, new ProgramaDiarioService(fuente as never, store as never, plan as never));
}

describe("Turnos — riego por día", () => {
  it("sin programación guardada usa el automático de la planificación", async () => {
    const r = await servicio().riego("la-redonda", "2026-12-07", "2026-12-13");
    // B1 (2 h) y B2 (1,5 h → 1) van juntos desde las 08:00 del martes.
    expect(r).toEqual([{ fecha: "2026-12-08", tramos: [[480, 540], [540, 600]], origen: "planificacion" }]);
  });

  it("un día con programación guardada manda sobre la planificación", async () => {
    const guardado = { fecha: "2026-12-08", inicio: null, horasConRiego: ["02:00"] };
    const r = await servicio([guardado]).riego("la-redonda", "2026-12-07", "2026-12-13");
    expect(r).toEqual([{ fecha: "2026-12-08", tramos: [[120, 180]], origen: "programa" }]);
  });

  it("lo que pasa de medianoche es del día siguiente", () => {
    const r = riegoParaTurnos([{ fecha: "2026-12-08", partida: "08:00", inicio: "08:00", origen: "planificacion", horasConRiego: ["23:00", "00:00"] }], "2026-12-01", "2026-12-31");
    expect(r).toEqual([
      { fecha: "2026-12-08", tramos: [[1380, 1440]], origen: "planificacion" },
      { fecha: "2026-12-09", tramos: [[0, 60]], origen: "planificacion" },
    ]);
  });

  it("formato anterior: lo que parte a las 17:00 o después es del día antes", () => {
    const r = riegoParaTurnos(
      [{ fecha: "2026-12-09", partida: "08:00", inicio: null, origen: "planificacion", horasConRiego: ["18:00", "09:00"] }],
      "2026-12-01",
      "2026-12-31",
    );
    expect(r).toEqual([
      { fecha: "2026-12-08", tramos: [[1080, 1140]], origen: "planificacion" },
      { fecha: "2026-12-09", tramos: [[540, 600]], origen: "planificacion" },
    ]);
  });
});
