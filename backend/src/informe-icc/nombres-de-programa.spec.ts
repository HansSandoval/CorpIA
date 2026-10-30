/**
 * El ICC cambia cómo nombra los programas (28-sep-2026: los de la 750 pasaron de
 * "750 7502o" a "7502o"). Estos tests fijan que un cambio así NO pierde riego en
 * silencio: se reconoce solo, se resuelve por configuración, o avisa en cuarentena.
 */
import { CATALOGO_LA_REDONDA, prepararCatalogo } from "./catalogo";
import type { EventoIcc } from "./modelo";
import { horasReales, parear } from "./pareador.logic";
import { parsearEvento } from "./parser.logic";

const P = "Programa de Irrigacion";
const catalogo = prepararCatalogo();
const ev = (texto: string, fila = 2, ts = "2026-09-28T11:08:08", cat = catalogo): EventoIcc =>
  parsearEvento({ fila, ts, evento: texto, falla: "" }, cat);

describe("reconocimiento de bloques", () => {
  it.each(["750 7502o", "750 7502O", "7502o", "7502O"])("'%s' es el bloque 7502O de la 750", (nombre) => {
    const e = ev(`${P} ${nombre} inicio. Agua Restante: 2:00:00`);
    expect([e.tipo, e.bloque, e.sector, e.orientacion]).toEqual(["bloque", "7502O", "750", "O"]);
  });

  it("sin sector delante, el sector sale de los 3 primeros dígitos del código", () => {
    const e = ev(`${P} 6251p inicio. Agua Restante: 2:30:00`);
    expect([e.bloque, e.sector, e.orientacion]).toEqual(["6251P", "625", "P"]);
  });

  it.each(["pozo", "75020", "7502", "12345O", "Bloque 9 RIEGO"])("'%s' no se confunde con un bloque", (nombre) => {
    expect(ev(`${P} ${nombre} inicio. Agua Restante: 0:30:00`).tipo).not.toBe("bloque");
  });
});

describe("alias de bloques", () => {
  const conAlias = prepararCatalogo({ ...CATALOGO_LA_REDONDA, aliasBloques: { "Bloque 1 RIEGO": "6001p" } });

  it("resuelve un nombre que no contiene el código", () => {
    const e = ev(`${P} Bloque 1 RIEGO inicio. Agua Restante: 0:30:00`, 2, "2026-09-28T11:08:08", conAlias);
    expect([e.tipo, e.bloque, e.sector, e.orientacion, e.motivo]).toEqual(["bloque", "6001P", "600", "P", null]);
  });

  it("un nombre que nadie declaró va a cuarentena", () => {
    expect(ev(`${P} Bloque 9 RIEGO inicio. Agua Restante: 0:30:00`).tipo).toBe("no_clasificado");
  });

  it("un alias sin código se rechaza al cargar el catálogo", () => {
    expect(() => prepararCatalogo({ ...CATALOGO_LA_REDONDA, aliasBloques: { "Bloque 1 RIEGO": "  " } })).toThrow(/falta el código/);
  });
});

describe("sector Clonal", () => {
  it.each([1, 2, 3, 4])("'Bloque %i RIEGO' es el bloque Proyecto(B%i) del sector Clonal", (n) => {
    const e = ev(`${P} Bloque ${n} RIEGO inicio. Agua Restante: 0:30:00`);
    expect([e.tipo, e.bloque, e.sector, e.orientacion]).toEqual(["bloque", `Proyecto(B${n})`, "Clonal", null]);
  });

  it("también 'en espera por falla de comunicación' cae en su bloque", () => {
    const e = ev(`${P} Bloque 1 RIEGO esta en espera por falla de comunicacion. Agua Restante:0:30:00.`);
    expect([e.estado, e.tipo, e.bloque]).toEqual(["espera", "bloque", "Proyecto(B1)"]);
  });

  it("un riego Clonal se parea por su código y cuenta como riego del bloque", () => {
    const { ciclos } = parear(
      [
        ev(`${P} Bloque 2 RIEGO inicio. Agua Restante: 0:30:00`, 2, "2026-10-28T13:34:26"),
        ev(`${P} Bloque 2 RIEGO finalizo. Agua Restante: 0:00:00. Caudal: 0,00 Flujo Expectativo 0,00`, 3, "2026-10-28T14:34:33"),
      ],
      null,
    );
    expect(ciclos.map((c) => [c.bloque, c.tipo, horasReales(c)])).toEqual([["Proyecto(B2)", "bloque", 0.5]]);
  });
});

describe("control de heladas", () => {
  it.each(["Bloque 4 Helada", "Bloque 1 CH", "HELADA (S1)", "EMERGENCIA HELADA", "REIMPULSION (HELADA)"])(
    "'%s' es helada: no es riego de un bloque",
    (nombre) => {
      const e = ev(`${P} ${nombre} inicio. Agua Restante: 99:00:00`);
      expect([e.tipo, e.bloque]).toEqual(["helada", null]);
    },
  );

  it("un nombre que solo contiene 'ch' dentro de otra palabra no es helada", () => {
    expect(ev(`${P} Bloque 1 CHICO inicio. Agua Restante: 0:30:00`).tipo).toBe("no_clasificado");
  });
});

describe("cuarentena", () => {
  it("un nombre que menciona un bloque pero no calza avisa cómo resolverlo", () => {
    const e = ev(`${P} RIEGO NUEVO 7502o sector inicio. Agua Restante: 2:00:00`);
    expect(e.tipo).toBe("no_clasificado");
    expect(e.motivo).toContain("7502O");
    expect(e.motivo).toContain("aliasBloques");
  });

  it("un nombre sin código conserva el motivo genérico", () => {
    expect(ev(`${P} algo raro inicio. Agua Restante: 2:00:00`).motivo).toBe("programa no está en ningún catálogo");
  });
});

describe("pareo", () => {
  it("un riego que cambia de nombre a mitad se parea igual", () => {
    const { ciclos, anomalias } = parear(
      [
        ev(`${P} 750 7502o inicio. Agua Restante: 2:00:00`, 2, "2026-09-28T11:08:08"),
        ev(`${P} 7502o finalizo. Agua Restante: 0:00:00. Caudal: 40,0 m³/h Flujo Expectativo 42,0 m³/h`, 3, "2026-09-28T13:08:08"),
      ],
      null,
    );
    expect(anomalias).toHaveLength(0);
    expect(ciclos).toHaveLength(1);
    expect([ciclos[0].bloque, ciclos[0].cierre, horasReales(ciclos[0])]).toEqual(["7502O", "cerrado", 2]);
  });

  it("los bloques de la 750 sin sector generan riego (la regresión real)", () => {
    const { ciclos } = parear(
      [
        ev(`${P} 7504o inicio. Agua Restante: 2:30:00`, 2, "2026-09-28T15:24:05"),
        ev(`${P} 7504o finalizo. Agua Restante: 0:00:00. Caudal: 0,00 m³/h Flujo Expectativo 0,00 m³/h`, 3, "2026-09-28T17:54:05"),
      ],
      null,
    );
    expect(ciclos.map((c) => [c.bloque, horasReales(c)])).toEqual([["7504O", 2.5]]);
  });
});
