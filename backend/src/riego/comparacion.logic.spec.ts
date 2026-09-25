import { compararRiego } from "./comparacion.logic";

const fechas = ["2026-09-07", "2026-09-08", "2026-09-09", "2026-09-10"];
const reg = (horas: number) => ({ horas, fuente: "manual" as const });

describe("compararRiego", () => {
  it("clasifica cada día con margen ±6%", () => {
    const r = compararRiego({
      fechas,
      bloques: ["A"],
      planificado: { A: [10, 10, 10, null] },
      regado: { A: [reg(10.6), reg(9), reg(11), reg(5)] },
    });
    expect(r.margen).toBe(0.06);
    expect(r.bloques[0].dias.map((d) => d.estado)).toEqual(["ok", "bajo", "sobre", "sin_plan"]);
  });

  it("borde exacto del 6% cuenta como ok", () => {
    const r = compararRiego({ fechas: [fechas[0]], bloques: ["A"], planificado: { A: [10] }, regado: { A: [reg(10.6)] } });
    expect(r.bloques[0].estado).toBe("ok");
  });

  it("plan sin registro es no_regado y domina el estado del bloque", () => {
    const r = compararRiego({
      fechas,
      bloques: ["A"],
      planificado: { A: [10, 10, null, null] },
      regado: { A: [reg(10), null, null, null] },
    });
    expect(r.bloques[0].dias[1].estado).toBe("no_regado");
    expect(r.bloques[0].estado).toBe("no_regado");
  });

  it("sin plan en toda la semana → sin_plan y totales suman lo regado", () => {
    const r = compararRiego({ fechas, bloques: ["A"], planificado: {}, regado: { A: [reg(2), null, null, null] } });
    expect(r.bloques[0].estado).toBe("sin_plan");
    expect(r.bloques[0].regadoTotal).toBe(2);
    expect(r.bloques[0].planificadoTotal).toBe(0);
  });
});
