import type { ActivacionHelada } from "../../contracts";
import { construirSeccionHeladas } from "./heladas.logic";

const DIAS = ["2026-10-26", "2026-10-27", "2026-10-28", "2026-10-29", "2026-10-30", "2026-10-31", "2026-11-01"];
const act = (o: Partial<ActivacionHelada>): ActivacionHelada => ({
  programa: "Bloque 4 Helada",
  jornada: "2026-10-28",
  inicio: "2026-10-28T20:06:37",
  fin: "2026-10-28T20:15:44",
  horas: 0.152,
  cierre: "cerrado",
  caudalM3h: 0,
  flujoEsperadoM3h: 0,
  ...o,
});

describe("sección Control heladas", () => {
  it("sin activaciones dice que no hubo y no dibuja tablas ni series", () => {
    const s = construirSeccionHeladas({ dias: DIAS, activaciones: [] });
    expect([s.id, s.titulo, s.semaforo]).toEqual(["heladas", "Control heladas", "ok"]);
    expect(s.titular).toMatch(/Sin activaciones/);
    expect(s.tablas).toEqual([]);
    expect(s.series).toEqual([]);
    expect(s.alertas).toEqual([]);
  });

  it("cuenta activaciones, horas y días con helada", () => {
    const s = construirSeccionHeladas({
      dias: DIAS,
      activaciones: [act({ horas: 2 }), act({ horas: 1.5, jornada: "2026-10-28" }), act({ horas: 3, jornada: "2026-10-30", programa: "HELADA (S1)" })],
    });
    expect(s.kpis.map((k) => [k.etiqueta, k.valor])).toEqual([
      ["Activaciones", "3"],
      ["Horas de control", "6,5"],
      ["Días con helada", "2"],
    ]);
    expect(s.series[0].valores).toEqual([0, 0, 3.5, 0, 3, 0, 0]);
    expect(s.tablas[0].filas).toHaveLength(3);
    expect(s.semaforo).toBe("ok");
  });

  it("una activación sin cierre pide atención y se marca en la tabla", () => {
    const s = construirSeccionHeladas({ dias: DIAS, activaciones: [act({ cierre: "sin_cierre", fin: null, horas: null })] });
    expect(s.semaforo).toBe("atencion");
    expect(s.alertas[0]).toMatch(/Bloque 4 Helada.*sin cierre/);
    expect(s.tablas[0].filas[0].tono).toBe("atencion");
    expect(s.tablas[0].filas[0].celdas[4]).toBe("—");
  });
});
