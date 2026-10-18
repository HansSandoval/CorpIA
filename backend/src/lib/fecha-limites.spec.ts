import { diasSemana, esFechaIsoValida, lunesDe, numeroSemanaIso, parseIso, sumarDias } from "./fecha";

/** Casos de borde: cambio de hora de Chile, fin de año, bisiestos, semana 53. Se corre con distintas TZ (ver auditoría). */
describe("fechas civiles: bordes", () => {
  it("sumar días no depende del cambio de hora (Chile: 5-sep-2026 adelanta, 4-abr-2026 atrasa)", () => {
    expect(sumarDias("2026-09-05", 1)).toBe("2026-09-06");
    expect(sumarDias("2026-09-06", 1)).toBe("2026-09-07");
    expect(sumarDias("2026-04-04", 1)).toBe("2026-04-05");
    expect(sumarDias("2026-04-05", -1)).toBe("2026-04-04");
    expect(diasSemana("2026-08-31")).toEqual(["2026-08-31", "2026-09-01", "2026-09-02", "2026-09-03", "2026-09-04", "2026-09-05", "2026-09-06"]);
    expect(diasSemana("2026-03-30")).toHaveLength(7);
  });

  it("fin de año, bisiestos y siglos", () => {
    expect(sumarDias("2026-12-31", 1)).toBe("2027-01-01");
    expect(sumarDias("2028-02-28", 1)).toBe("2028-02-29");
    expect(sumarDias("2027-02-28", 1)).toBe("2027-03-01");
    expect(esFechaIsoValida("2100-02-29")).toBe(false); // 2100 no es bisiesto
    expect(esFechaIsoValida("2000-02-29")).toBe(true);
    expect(sumarDias("2026-01-01", 365)).toBe("2027-01-01");
    expect(sumarDias("2026-01-01", -1)).toBe("2025-12-31");
  });

  it("lunesDe cae siempre en lunes, incluso en domingo y en cambio de año", () => {
    expect(lunesDe("2026-09-07")).toBe("2026-09-07"); // lunes
    expect(lunesDe("2026-09-13")).toBe("2026-09-07"); // domingo
    expect(lunesDe("2027-01-01")).toBe("2026-12-28"); // viernes que pertenece a la semana del 28-dic
    expect(lunesDe("2024-02-29")).toBe("2024-02-26");
  });

  it("semana ISO: 2026 tiene 53 semanas; el 1-ene-2027 aún es la 53", () => {
    expect(numeroSemanaIso("2026-01-01")).toBe(1);
    expect(numeroSemanaIso("2026-12-31")).toBe(53);
    expect(numeroSemanaIso("2027-01-01")).toBe(53);
    expect(numeroSemanaIso("2027-01-04")).toBe(1);
    expect(numeroSemanaIso("2024-12-30")).toBe(1); // lunes 30-dic-2024 ya es la semana 1 de 2025
    expect(numeroSemanaIso("2021-01-03")).toBe(53);
  });

  it("parseIso es medianoche UTC exacta", () => {
    expect(parseIso("2026-09-05")).toBe(Date.UTC(2026, 8, 5));
    expect(() => parseIso("2026-02-30")).toThrow();
  });
});
