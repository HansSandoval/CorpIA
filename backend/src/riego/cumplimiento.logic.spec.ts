import { compararRiego } from "./comparacion.logic";
import { indicadores, recortar, semaforoDe, tendenciaSemanal } from "./cumplimiento.logic";
import { azar, simularHoras } from "./simulador.logic";

const reg = (horas: number) => ({ horas, fuente: "manual" as const });
const info = [
  { codigo: "A", sector: "600", ppSistemaMmh: 2, caudalLs: 10 },
  { codigo: "B", sector: "600", ppSistemaMmh: 2, caudalLs: 10 },
  { codigo: "C", sector: "625", ppSistemaMmh: 1, caudalLs: 5 },
];

describe("compararRiego — pendiente, desviación y riego fuera de plan", () => {
  const fechas = ["2026-09-07", "2026-09-08", "2026-09-09", "2026-09-10"];

  it("hoy y futuro sin registro quedan pendientes y no cuentan para el estado del bloque", () => {
    const r = compararRiego({
      fechas,
      bloques: ["A"],
      planificado: { A: [10, 10, 10, 10] },
      regado: { A: [reg(10), null, null, null] },
      hoy: "2026-09-09",
    });
    expect(r.bloques[0].dias.map((d) => d.estado)).toEqual(["ok", "no_regado", "pendiente", "pendiente"]);
    expect(r.bloques[0].estado).toBe("no_regado");
    expect(r.bloques[0].planEvaluado).toBe(20);
    expect(r.bloques[0].regadoEvaluado).toBe(10);
    expect(r.bloques[0].desviacionPct).toBe(-50);
  });

  it("un día de hoy que ya tiene registro sí se evalúa", () => {
    const r = compararRiego({ fechas: ["2026-09-09"], bloques: ["A"], planificado: { A: [10] }, regado: { A: [reg(10.2)] }, hoy: "2026-09-09" });
    expect(r.bloques[0].dias[0].estado).toBe("ok");
  });

  it("solo días pendientes → el bloque queda pendiente", () => {
    const r = compararRiego({ fechas, bloques: ["A"], planificado: { A: [null, null, 5, 5] }, regado: {}, hoy: "2026-09-09" });
    expect(r.bloques[0].estado).toBe("pendiente");
    expect(r.bloques[0].desviacionPct).toBeNull();
  });

  it("riego en día sin plan se suma aparte", () => {
    const r = compararRiego({ fechas, bloques: ["A"], planificado: { A: [10, null, null, null] }, regado: { A: [reg(10), reg(3), null, null] } });
    expect(r.bloques[0].regadoFueraDePlan).toBe(3);
    expect(r.bloques[0].desviacionPct).toBe(0);
  });
});

describe("indicadores de cumplimiento", () => {
  const fechas = ["2026-09-07", "2026-09-08"];
  const comp = compararRiego({
    fechas,
    bloques: ["A", "B", "C"],
    planificado: { A: [10, 10], B: [10, 10], C: [4, null] },
    regado: { A: [reg(10), reg(10.5)], B: [null, reg(8)], C: [reg(4), reg(2)] },
  });
  const ind = indicadores(comp, info);

  it("cuenta días evaluados, ok y estados", () => {
    expect(ind.diasEvaluados).toBe(5);
    expect(ind.diasOk).toBe(3);
    expect(ind.cumplimientoPct).toBe(60);
    expect(ind.diasNoRegados).toBe(1);
    expect(ind.diasBajo).toBe(1);
    expect(ind.semaforo).toBe("critico");
    expect(ind.horasPlan).toBe(44);
    expect(ind.horasRegadas).toBe(32.5);
    expect(ind.horasFueraDePlan).toBe(2);
    expect(ind.bloquesPorEstado).toMatchObject({ ok: 2, no_regado: 1 });
  });

  it("pasa horas a mm y m³ con el pp y caudal de cada bloque", () => {
    expect(ind.mmPlan).toBe(40 * 2 + 4 * 1);
    expect(ind.m3Plan).toBe(Math.round(40 * 10 * 3.6 + 4 * 5 * 3.6));
  });

  it("agrupa por sector y ordena críticos por gravedad", () => {
    expect(ind.porSector.map((s) => [s.sector, s.cumplimientoPct])).toEqual([
      ["600", 50],
      ["625", 100],
    ]);
    expect(ind.criticos.map((c) => c.bloqueId)).toEqual(["B"]);
    expect(ind.criticos[0]).toMatchObject({ diasNoRegados: 1, diasFuera: 1 });
  });

  it("recortar recalcula el bloque solo con los días del sub-rango", () => {
    const r = recortar(comp, "2026-09-07", "2026-09-07");
    expect(r.bloques.find((b) => b.bloqueId === "B")!.estado).toBe("no_regado");
    expect(indicadores(r, info).diasEvaluados).toBe(3);
  });

  it("tendencia semanal por lunes", () => {
    const t = tendenciaSemanal(comp, [{ lunes: "2026-09-07", domingo: "2026-09-13", numero: 37 }]);
    expect(t[0]).toMatchObject({ numero: 37, cumplimientoPct: 60, simulado: false });
  });

  it("semáforo: ≥90 ok, ≥75 atención, resto crítico, sin días sin datos", () => {
    expect([semaforoDe(95), semaforoDe(80), semaforoDe(50), semaforoDe(null)]).toEqual(["ok", "atencion", "critico", "sin_datos"]);
  });
});

describe("simulador de riego", () => {
  it("es determinista y no inventa riego sin plan", () => {
    expect(simularHoras("6001P", "2026-09-10", 4)).toBe(simularHoras("6001P", "2026-09-10", 4));
    expect(simularHoras("6001P", "2026-09-10", 0)).toBe(0);
    expect(azar("x")).toBeGreaterThanOrEqual(0);
    expect(azar("x")).toBeLessThan(1);
  });

  it("la mayoría de los días cae dentro de ±6%, con algunos fuera y pocos sin regar", () => {
    let ok = 0;
    let cero = 0;
    const N = 4000;
    for (let i = 0; i < N; i++) {
      const bloque = `B${i % 46}`;
      const fecha = `2026-${String(1 + (i % 12)).padStart(2, "0")}-${String(1 + (i % 28)).padStart(2, "0")}`;
      const h = simularHoras(bloque, fecha, 5);
      if (h === 0) cero++;
      else if (Math.abs(h - 5) / 5 <= 0.06) ok++;
    }
    expect(ok / N).toBeGreaterThan(0.6);
    expect(ok / N).toBeLessThan(0.95);
    expect(cero / N).toBeGreaterThan(0.01);
    expect(cero / N).toBeLessThan(0.08);
  });
});
