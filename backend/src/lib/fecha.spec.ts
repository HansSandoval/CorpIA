import { diasEntre, diasSemana, esFechaIsoValida, hoyLocal, lunesDe, parseIso, sumarDias } from "./fecha";

describe("esFechaIsoValida", () => {
  it("acepta fechas reales", () => {
    expect(esFechaIsoValida("2026-09-11")).toBe(true);
    expect(esFechaIsoValida("2026-01-31")).toBe(true);
  });

  it("rechaza fechas imposibles (día/mes que no existe)", () => {
    expect(esFechaIsoValida("2024-02-30")).toBe(false); // febrero nunca tiene 30
    expect(esFechaIsoValida("2026-13-01")).toBe(false); // mes 13
    expect(esFechaIsoValida("2026-00-01")).toBe(false); // mes 0
    expect(esFechaIsoValida("2026-02-29")).toBe(false); // 2026 no es bisiesto
  });

  it("acepta el 29 de febrero en años bisiestos", () => {
    expect(esFechaIsoValida("2024-02-29")).toBe(true);
  });

  it("rechaza formato distinto a YYYY-MM-DD", () => {
    expect(esFechaIsoValida("11-09-2026")).toBe(false);
    expect(esFechaIsoValida("2026/09/11")).toBe(false);
    expect(esFechaIsoValida("2026-9-11")).toBe(false); // sin cero a la izquierda
    expect(esFechaIsoValida("")).toBe(false);
    expect(esFechaIsoValida(null)).toBe(false);
    expect(esFechaIsoValida(undefined)).toBe(false);
    expect(esFechaIsoValida(20260911)).toBe(false);
  });
});

describe("sumarDias / diasEntre — alrededor de medianoche y cambios de mes/año", () => {
  it("cruza la medianoche sin desfase (no usa hora local del proceso)", () => {
    expect(sumarDias("2026-09-11", 1)).toBe("2026-09-12");
    expect(sumarDias("2026-09-11", -1)).toBe("2026-09-10");
  });

  it("cruza fin de mes y fin de año", () => {
    expect(sumarDias("2026-09-30", 1)).toBe("2026-10-01");
    expect(sumarDias("2026-12-31", 1)).toBe("2027-01-01");
    expect(sumarDias("2027-01-01", -1)).toBe("2026-12-31");
  });

  it("cruza el 29 de febrero en año bisiesto y lo salta en año normal", () => {
    expect(sumarDias("2024-02-28", 1)).toBe("2024-02-29");
    expect(sumarDias("2026-02-28", 1)).toBe("2026-03-01"); // 2026 no es bisiesto
  });

  it("diasEntre es el inverso de sumarDias", () => {
    expect(diasEntre("2026-09-07", "2026-09-13")).toBe(6);
    expect(diasEntre("2026-09-13", "2026-09-07")).toBe(-6);
    expect(diasEntre("2026-01-01", "2027-01-01")).toBe(365); // 2026 no bisiesto
  });

  it("lanza en fecha inválida en vez de devolver un resultado silenciosamente mal", () => {
    expect(() => sumarDias("2024-02-30", 1)).toThrow();
    expect(() => diasEntre("2026-13-01", "2026-01-01")).toThrow();
  });
});

describe("lunesDe / diasSemana", () => {
  it("el lunes de un lunes es el mismo día", () => {
    expect(lunesDe("2026-09-07")).toBe("2026-09-07");
  });

  it("el lunes de un domingo es el lunes de ESA semana (no la siguiente)", () => {
    expect(lunesDe("2026-09-13")).toBe("2026-09-07");
  });

  it("diasSemana da los 7 días lunes->domingo en orden", () => {
    expect(diasSemana("2026-09-07")).toEqual([
      "2026-09-07", "2026-09-08", "2026-09-09", "2026-09-10", "2026-09-11", "2026-09-12", "2026-09-13",
    ]);
  });
});

describe("hoyLocal", () => {
  it("da la fecha local del proceso, no UTC (regresión: antes usaba toISOString())", () => {
    jest.useFakeTimers();
    // 23:30 hora local del proceso de test, cualquiera sea su TZ — con
    // toISOString() (UTC) esto podía reportar el día SIGUIENTE si TZ < UTC.
    jest.setSystemTime(new Date(2026, 8, 11, 23, 30, 0)); // mes 8 = septiembre (0-index)
    expect(hoyLocal()).toBe("2026-09-11");
    jest.useRealTimers();
  });

  it("devuelve exactamente formato YYYY-MM-DD con ceros a la izquierda", () => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date(2026, 0, 5, 10, 0, 0)); // 5 de enero
    expect(hoyLocal()).toBe("2026-01-05");
    jest.useRealTimers();
  });
});

describe("parseIso", () => {
  it("da la misma época UTC para el mismo día sin importar cuántas veces se llame", () => {
    expect(parseIso("2026-09-11")).toBe(parseIso("2026-09-11"));
  });
});
