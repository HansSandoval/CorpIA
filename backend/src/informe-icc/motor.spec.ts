/**
 * El informe de muestra (197 eventos reales del 9 y 10 de julio de 2026) con
 * los resultados que entrega la app de escritorio `riegos-icc`. Es la prueba
 * de que el puerto a TypeScript no perdió ninguna regla.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { leerInformeXls } from "./lector-xls";
import type { ResultadoInforme, RiegoDia } from "./modelo";
import { procesarInforme } from "./motor";
import { horasReales, horasReloj } from "./pareador.logic";

const informe = leerInformeXls(readFileSync(join(__dirname, "..", "..", "test", "fixtures", "icc", "informe_muestra.xls")));
/** Como la app de escritorio: jornada por día calendario. */
const escritorio = procesarInforme(informe.filas, { horaCorte: null, maxHorasAbierto: null });
/** Como trabaja CorpIA: lo que parte desde las 17:00 es del día siguiente. */
const corpia = procesarInforme(informe.filas);

function bloque(res: ResultadoInforme, clave: string): RiegoDia {
  const f = res.riegos.find((r) => r.clave === clave);
  if (!f) throw new Error(`sin riego para ${clave}`);
  return f;
}

// bloque -> [ciclos, horas regadas, todos completos, caudal, flujo esperado, desviación %]
const ESPERADO: Record<string, [number, number, boolean, number, number, number | null]> = {
  "6252O": [1, 0.6233, true, 79.1, 88.2, -10.3],
  "6754O": [1, 3.2908, true, 48.3, 0, null],
  "7253O": [1, 2.5, true, 34.5, 39.1, -11.8],
  "6254O": [1, 2.0, true, 76.0, 86.3, -11.9],
  "6501O": [1, 2.0, true, 62.2, 59.9, 3.8],
  "6002P": [1, 2.0, true, 41.4, 0, null],
  "7251O": [1, 2.0, true, 45.7, 40.6, 12.6],
  "6751P": [1, 2.0, true, 56.3, 0, null],
  "6252P": [1, 2.0, true, 61.0, 62.2, -1.9],
  "6505O": [1, 2.0, true, 39.9, 39.9, 0.0],
  "7001O": [1, 1.6194, false, 35.27, 42.47, -17.0],
  "7503O": [2, 1.8731, false, 19.15, 0, null],
  "6751O": [1, 0.2392, false, 52.2, 0, null],
  "7252O": [1, 1.07, false, 26.0, 26.0, 0.0],
};

describe("informe de muestra", () => {
  it("lee los 197 eventos y no descarta ninguno", () => {
    expect(informe.hoja).toBe("tmp4587");
    expect(informe.filas).toHaveLength(197);
    const porTipo = (t: string) => escritorio.eventos.filter((e) => e.tipo === t).length;
    expect([porTipo("bloque"), porTipo("impulsion"), porTipo("ornamental")]).toEqual([35, 118, 44]);
    expect(escritorio.noClasificados).toHaveLength(0);
  });

  it("14 bloques regaron", () => {
    expect(new Set(escritorio.riegos.filter((r) => r.tipo === "bloque").map((r) => r.clave)).size).toBe(14);
    expect(Object.keys(ESPERADO).sort()).toEqual(
      [...new Set(escritorio.riegos.filter((r) => r.tipo === "bloque").map((r) => r.clave))].sort(),
    );
  });

  it.each(Object.keys(ESPERADO).sort())("%s da lo mismo que la app de escritorio", (codigo) => {
    const [ciclos, horas, completos, caudal, esperado, desv] = ESPERADO[codigo];
    const f = bloque(escritorio, codigo);
    expect(f.nCiclos).toBe(ciclos);
    expect(f.horasContador).toBeCloseTo(horas, 4);
    expect(f.todosCompletos).toBe(completos);
    expect(f.caudalM3h).toBeCloseTo(caudal, 1);
    expect(f.flujoEsperadoM3h).toBeCloseTo(esperado, 1);
    if (desv == null) expect(f.desvCaudalPct).toBeNull();
    else expect(f.desvCaudalPct).toBeCloseTo(desv, 0);
  });

  it("las horas salen del Agua Restante, no del reloj", () => {
    // 7001O: el reloj marca 7:38, el riego real fue 1:37:10.
    const c = bloque(escritorio, "7001O").ciclos[0];
    expect(horasReales(c)).toBeCloseTo(1.6194, 4);
    expect(horasReloj(c)).toBeGreaterThan(7);
  });

  it("varios 'inicio' seguidos son un solo riego", () => {
    const f = bloque(escritorio, "6501O");
    expect(f.nCiclos).toBe(1);
    expect(f.horasContador).toBe(2);
    expect(f.observaciones.join()).toContain("re-anuncio");
    expect(bloque(escritorio, "6002P").nCiclos).toBe(1);
  });

  it("un riego cortado y retomado no cuenta dos veces lo programado", () => {
    // 7503O parte en 2:30, corta en 1:57:42 y retoma justo ahí.
    const f = bloque(escritorio, "7503O");
    expect(f.ciclos.map((c) => Number(horasReales(c)?.toFixed(4)))).toEqual([0.5383, 1.3347]);
    expect(f.horasProgramadasIcc).toBe(2.5);
    expect(f.cortes).toBe(2);
    expect(f.pendienteSeg).toBe(37 * 60 + 37);
  });

  it("no divide por un flujo esperado en 0", () => {
    for (const codigo of ["6754O", "6002P", "6751P", "6751O", "7503O"]) {
      expect(bloque(escritorio, codigo).flujoEsperadoM3h).toBe(0);
      expect(bloque(escritorio, codigo).desvCaudalPct).toBeNull();
    }
  });

  it("los ornamentales van en su propia fila y la impulsión no entra al riego", () => {
    const orn = escritorio.riegos.filter((r) => r.tipo === "ornamental");
    expect(orn.map((r) => [r.clave, r.nCiclos, r.horasProgramadasIcc])).toEqual([["ORNAMENTALES REIMPULSION", 22, 5]]);
    expect(escritorio.riegos.some((r) => r.tipo === "impulsion")).toBe(false);
    expect(escritorio.ciclos.some((c) => c.tipo === "impulsion" && c.programaNorm === "POZO")).toBe(true);
  });

  it("detecta la recarga del pozo y ningún ciclo da horas absurdas", () => {
    expect(escritorio.anomalias.some((a) => a.clase === "recarga_entre_ciclos" && a.programa.toLowerCase().includes("pozo"))).toBe(
      true,
    );
    for (const c of escritorio.ciclos) {
      const h = horasReales(c);
      if (h != null) expect(h).toBeLessThanOrEqual(24);
    }
  });
});

describe("jornada de la planificación", () => {
  it("por día calendario el informe abarca dos días; con el corte de CorpIA, uno solo", () => {
    expect([...new Set(escritorio.riegos.map((r) => r.jornada))]).toEqual(["2026-07-09", "2026-07-10"]);
    // Todo lo del 9 parte después de las 22:00: es riego del día 10.
    expect([...new Set(corpia.riegos.map((r) => r.jornada))]).toEqual(["2026-07-10"]);
  });

  it("el corte no cambia las horas regadas, solo el día al que se cargan", () => {
    const total = (res: ResultadoInforme) =>
      res.riegos.filter((r) => r.tipo === "bloque").reduce((a, r) => a + (r.horasContador ?? 0), 0);
    expect(total(corpia)).toBeCloseTo(total(escritorio), 6);
    expect(corpia.riegos.filter((r) => r.tipo === "bloque")).toHaveLength(14);
  });
});
