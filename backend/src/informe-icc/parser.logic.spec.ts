import { prepararCatalogo } from "./catalogo";
import type { FilaInforme } from "./modelo";
import { formatearDuracion, parsearDuracion, parsearEvento, parsearNumero } from "./parser.logic";

const catalogo = prepararCatalogo();
const fila = (evento: string, falla = ""): FilaInforme => ({ fila: 2, ts: "2026-07-09T22:00:00", evento, falla });
const ev = (texto: string) => parsearEvento(fila(texto), catalogo);

describe("formato del texto del ICC", () => {
  it("Agua Restante no es una hora del día: llega a 99:00:00", () => {
    expect(parsearDuracion("99:00:00")).toBe(99 * 3600);
    expect(parsearDuracion("31:14:00")).toBe(31 * 3600 + 14 * 60);
    expect(parsearDuracion("0:00:00")).toBe(0);
    expect(formatearDuracion(99 * 3600)).toBe("99:00:00");
    expect(formatearDuracion(3600 + 37 * 60 + 10)).toBe("1:37:10");
    expect(formatearDuracion(null)).toBe("");
  });

  it("decimal con coma", () => {
    expect(parsearNumero("79,1")).toBe(79.1);
    expect(parsearNumero("0,00")).toBe(0);
    expect(parsearNumero("19,43")).toBe(19.43);
    expect(parsearNumero("1.234,5")).toBe(1234.5);
    expect(parsearNumero(null)).toBeNull();
    expect(parsearNumero("  ")).toBeNull();
  });

  it("la unidad m³/h es opcional", () => {
    const sin = ev("Programa de Irrigacion pozo finalizo. Agua Restante: 31:12:00. Caudal: 0,00 Flujo Expectativo 0,00");
    expect([sin.caudalM3h, sin.flujoEsperadoM3h, sin.tipo]).toEqual([0, 0, "impulsion"]);

    const con = ev(
      "Programa de Irrigacion 625 6252O finalizo. Agua Restante: 0:00:00. Caudal: 79,1 m³/h Flujo Expectativo 88,2 m³/h",
    );
    expect([con.caudalM3h, con.flujoEsperadoM3h]).toEqual([79.1, 88.2]);
    expect([con.bloque, con.sector, con.orientacion]).toEqual(["6252O", "625", "O"]);
  });

  it("'finalizo' e 'Irrigacion' vienen sin tilde; con tilde no se inventa nada", () => {
    expect(
      ev("Programa de Irrigacion 700 7001o finalizo. Agua Restante: 0:22:50. Caudal: 35,27 m³/h Flujo Expectativo 42,47 m³/h")
        .estado,
    ).toBe("finalizo");
    const raro = ev("Programa de Irrigación 700 7001o finalizó. Agua Restante: 0:00:00");
    expect(raro.tipo).toBe("no_clasificado");
    expect(raro.motivo).toBeTruthy();
  });

  it("el mismo bloque aparece como 6754o y 6754O", () => {
    const a = ev("Programa de Irrigacion 675 6754o inicio. Agua Restante: 3:17:27");
    const b = ev("Programa de Irrigacion 675 6754O inicio. Agua Restante: 3:17:27");
    expect(a.bloque).toBe("6754O");
    expect(b.bloque).toBe("6754O");
    expect(a.restanteSeg).toBe(3 * 3600 + 17 * 60 + 27);
  });

  it("un texto desconocido queda sin clasificar, no se descarta", () => {
    const e = ev("Se cayó la bomba del sector 3");
    expect(e.tipo).toBe("no_clasificado");
    expect(e.texto).toBe("Se cayó la bomba del sector 3");
    expect(e.motivo).toBeTruthy();
  });
});

describe("clasificación por nombre", () => {
  it("el nombre puede traer paréntesis, '+' y espacios", () => {
    const e = ev(
      "Programa de Irrigacion impu+reimpu (INVIERNO) finalizo. Agua Restante: 98:10:00. Caudal: 0,00 Flujo Expectativo 0,00",
    );
    expect(e.programa).toBe("impu+reimpu (INVIERNO)");
    expect(e.tipo).toBe("impulsion");
    expect(e.motivo).toBeNull();
  });

  it("la variante (VERANO) se resuelve por nombre base y queda avisada", () => {
    const e = ev("Programa de Irrigacion impu+reimpu (VERANO) inicio. Agua Restante: 99:00:00");
    expect(e.tipo).toBe("impulsion");
    expect(e.motivo).toContain("base");
  });

  it("ornamentales es riego aunque cicle igual que la impulsión", () => {
    expect(ev("Programa de Irrigacion ornamentales reimpulsion inicio. Agua Restante: 5:00:00").tipo).toBe("ornamental");
  });

  it("los pozos y reimpulsiones con tilde son impulsión", () => {
    expect(ev("Programa de Irrigacion REIMPULSIÓN EMERGENCIA inicio. Agua Restante: 99:00:00").tipo).toBe("impulsion");
    expect(ev("Programa de Irrigacion POZO SANTA ISABEL NUEVO inicio. Agua Restante: 99:00:00").tipo).toBe("impulsion");
    expect(ev("Programa de Irrigacion Impulsión Santa Isabel nuevo impulsión 1 y 2 inicio. Agua Restante: 9:00:00").tipo).toBe(
      "impulsion",
    );
  });

  it("los programas de helada tienen su propio tipo y no son riego de un bloque", () => {
    for (const nombre of ["HELADA (S1)", "EMERGENCIA HELADA", "Bloque 3 Helada", "REIMPULSION (HELADA)"]) {
      const e = ev(`Programa de Irrigacion ${nombre} inicio. Agua Restante: 4:00:00`);
      expect([nombre, e.tipo, e.bloque]).toEqual([nombre, "helada", null]);
    }
  });

  it("un programa de prueba queda sin clasificar", () => {
    expect(ev("Programa de Irrigacion NO CONSIDERAR inicio. Agua Restante: 1:00:00").tipo).toBe("no_clasificado");
  });
});

describe("en espera por falla de comunicación", () => {
  it("se reconoce como falla del bloque, sin abrir ni cerrar un riego", () => {
    const e = parsearEvento(
      fila("Programa de Irrigacion 600 6003p esta en espera por falla de comunicacion. Agua Restante:1:12:30.", "X"),
      catalogo,
    );
    expect([e.estado, e.tipo, e.bloque, e.restanteSeg, e.falla]).toEqual(["espera", "bloque", "6003P", 4350, "X"]);
  });
});
