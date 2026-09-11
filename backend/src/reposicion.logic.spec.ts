import { calcularSemana, etoEfectivo } from "./reposicion.logic";
import type { Bloque } from "./contracts";

function bloque(overrides: Partial<Bloque> = {}): Bloque {
  return {
    id: "b1",
    codigo: "b1",
    campoId: "c1",
    sector: "600",
    orientacion: "O",
    especie: "palto",
    variedad: "hass",
    anioPlantacion: 2015,
    superficieHa: 1,
    ppSistemaMmh: 2,
    horasNormales: 2,
    mmPorRiego: 4,
    caudalLs: 10,
    ...overrides,
  };
}

describe("etoEfectivo", () => {
  it("usa el valor real cuando existe", () => {
    expect(etoEfectivo([1, 2, 3], [null, 9, null])).toEqual([1, 9, 3]);
  });

  it("cae al teórico si no hay dato real ese día", () => {
    expect(etoEfectivo([1, 2, 3], [null, null, null])).toEqual([1, 2, 3]);
  });
});

describe("calcularSemana", () => {
  const et0 = [2, 2, 2, 2, 2, 2, 2]; // promedio 2, demanda = 14
  const lluvia = [0, 0, 0, 0, 0, 0, 0];

  it("mm_riego sale de horas realmente regadas × pp_sistema, no de días × mm fijo (criterio Semana 24)", () => {
    const b = bloque({ ppSistemaMmh: 2 });
    // 2h un día, 4h otro: total 6h -> 12mm, sin importar que sean 2 días.
    const horas = { b1: [2, null, 4, null, null, null, null] };
    const r = calcularSemana([b], et0, lluvia, horas);
    expect(r.filas[0].horasTotal).toBe(6);
    expect(r.filas[0].diasRegados).toBe(2);
    expect(r.filas[0].mmRiego).toBe(12); // 6 * 2, NO 2 días * mmPorRiego(4) = 8
  });

  it("cambiar solo las horas de un día ya regado mueve el % de reposición (regresión del bug reportado)", () => {
    const b = bloque({ ppSistemaMmh: 2 });
    const con2h = calcularSemana([b], et0, lluvia, { b1: [2, null, null, null, null, null, null] });
    const con4h = calcularSemana([b], et0, lluvia, { b1: [4, null, null, null, null, null, null] });
    expect(con4h.filas[0].mmRiego).toBeGreaterThan(con2h.filas[0].mmRiego);
    expect(con4h.filas[0].reposicionPct).toBeGreaterThan(con2h.filas[0].reposicionPct);
  });

  it("la lluvia se suma a lo regado (v4: la lluvia cuenta como reposición)", () => {
    const b = bloque({ ppSistemaMmh: 2 });
    const horas = { b1: [2, null, null, null, null, null, null] }; // 4mm regados
    const sinLluvia = calcularSemana([b], et0, [0, 0, 0, 0, 0, 0, 0], horas);
    const conLluvia = calcularSemana([b], et0, [5, 0, 0, 0, 0, 0, 0], horas);
    expect(conLluvia.filas[0].mmRecuperados).toBe(sinLluvia.filas[0].mmRecuperados + 5);
  });

  it("demanda 0 no revienta con división por cero", () => {
    const b = bloque();
    const r = calcularSemana([b], [0, 0, 0, 0, 0, 0, 0], lluvia, { b1: [2, null, null, null, null, null, null] });
    expect(r.demanda).toBe(0);
    expect(r.filas[0].reposicionPct).toBe(0);
  });

  it("un bloque sin horas guardadas no explota (usa fila de nulls)", () => {
    const b = bloque();
    const r = calcularSemana([b], et0, lluvia, {});
    expect(r.filas[0].horasTotal).toBe(0);
    expect(r.filas[0].diasRegados).toBe(0);
  });

  it("reposicionPromedio solo promedia bloques que de verdad recibieron agua", () => {
    const seco = bloque({ id: "seco" });
    const regado = bloque({ id: "regado", ppSistemaMmh: 2 });
    const r = calcularSemana(
      [seco, regado],
      et0,
      lluvia,
      { regado: [2, null, null, null, null, null, null] }, // "seco" ni siquiera tiene entrada
    );
    expect(r.reposicionPromedio).toBe(r.filas.find((f) => f.bloqueId === "regado")!.reposicionPct);
  });
});
