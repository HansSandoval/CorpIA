import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as m from "./mappers";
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

describe("mappers.semanaDatos", () => {
  it("siempre devuelve 7 días empezando en lunes, sin importar qué día de la semana se pida", () => {
    const s = m.semanaDatos(excel, "2026-09-10"); // un jueves
    expect(s.lunes).toBe("2026-09-07");
    expect(s.dias).toEqual([
      "2026-09-07", "2026-09-08", "2026-09-09", "2026-09-10", "2026-09-11", "2026-09-12", "2026-09-13",
    ]);
    expect(s.et0).toHaveLength(7);
    expect(s.lluvia).toHaveLength(7);
  });

  it("`horas` trae una entrada por bloque, siempre de 7 posiciones", () => {
    const s = m.semanaDatos(excel, "2026-09-07");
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
