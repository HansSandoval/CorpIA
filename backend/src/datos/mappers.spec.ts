import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as m from "./mappers";
import * as c from "./calculos";
import type { ExcelData } from "./datos.service";

// Datos reales del fundo — evita un fixture inventado que se desincronice
// del formato real del Excel.
const excel = JSON.parse(readFileSync(join(__dirname, "..", "..", "prisma", "seed-data.json"), "utf-8")) as ExcelData;
const CAMPO_ID = "la-redonda";

describe("mappers.campos / mappers.bloques", () => {
  it("da el campo único del Excel", () => {
    const campos = m.campos(excel);
    expect(campos).toHaveLength(1);
    expect(campos[0].id).toBe(CAMPO_ID);
  });

  it("Bloque.id === Bloque.codigo (invariante de la que depende toda la validación de campoId en los services)", () => {
    const bloques = m.bloques(excel, CAMPO_ID);
    expect(bloques.length).toBeGreaterThan(0);
    for (const b of bloques) expect(b.id).toBe(b.codigo);
  });

  it("todos los bloques traen campoId, sector y caudal", () => {
    for (const b of m.bloques(excel, CAMPO_ID)) {
      expect(b.campoId).toBe(CAMPO_ID);
      expect(typeof b.sector).toBe("string");
      expect(b.sector.length).toBeGreaterThan(0);
      expect(typeof b.caudalLs).toBe("number");
    }
  });
});

const semana = (lunes: string) =>
  c.semanaDatos(
    lunes,
    m.bloques(excel, CAMPO_ID),
    m.climaDiario(excel),
    m.registroDiario(excel),
    c.etoHistoricoEditable(m.etoHistoricoBase(excel)),
  );

describe("calculos.semanaDatos (con datos del Excel)", () => {
  it("siempre devuelve 7 días empezando en lunes, sin importar qué día de la semana se pida", () => {
    const s = semana("2026-09-10"); // un jueves
    expect(s.lunes).toBe("2026-09-07");
    expect(s.dias).toEqual([
      "2026-09-07", "2026-09-08", "2026-09-09", "2026-09-10", "2026-09-11", "2026-09-12", "2026-09-13",
    ]);
    expect(s.et0).toHaveLength(7);
    expect(s.lluvia).toHaveLength(7);
  });

  it("`horas` trae una entrada por bloque, siempre de 7 posiciones", () => {
    const s = semana("2026-09-07");
    const bloques = m.bloques(excel, CAMPO_ID);
    for (const b of bloques) {
      expect(s.horas[b.id]).toHaveLength(7);
    }
  });
});

describe("mappers.plantillas", () => {
  it("siempre las 3 zonas, en el mismo orden", () => {
    const p = m.plantillas(excel, CAMPO_ID);
    expect(p.map((x) => x.id)).toEqual(["ORIENTE", "CENTRO", "PONIENTE"]);
  });
});

describe("calculos.temporadaDe / etoHistoricoEditable", () => {
  it("la temporada va de mayo a abril", () => {
    expect(c.temporadaDe("2026-09-25")).toEqual({ desde: "2026-05-01", hasta: "2027-04-30" });
    expect(c.temporadaDe("2027-03-10")).toEqual({ desde: "2026-05-01", hasta: "2027-04-30" });
  });

  it("el promedio calculado del ETo coincide con el que traía el Excel (años 2023-2025)", () => {
    const eto = c.etoHistoricoEditable(m.etoHistoricoBase(excel), {}, [2023, 2024, 2025]);
    for (const fila of excel.eto_historico_mensual) {
      const mes = eto.meses.find((x) => x.mes === String(fila.mes).trim());
      expect(mes?.promedio).toBeCloseTo(Number(fila.promedio), 1);
    }
  });
});
