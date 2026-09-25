import { compararRiego } from "../riego/comparacion.logic";
import { indicadores } from "../riego/cumplimiento.logic";
import type { ResumenEjecutivo } from "../contracts";
import { construirSeccionRiego } from "./secciones/riego.logic";
import { construirSeccionClima } from "./secciones/clima.logic";
import { correoResumen } from "./resumen-correo";
import { numeroSemanaIso } from "../lib/fecha";

const reg = (horas: number) => ({ horas, fuente: "simulado" as const });
const info = [
  { codigo: "6001P", sector: "600", ppSistemaMmh: 2, caudalLs: 10 },
  { codigo: "6252O", sector: "625", ppSistemaMmh: 2, caudalLs: 10 },
];

function seccionRiego() {
  const comp = compararRiego({
    fechas: ["2026-09-14", "2026-09-15"],
    bloques: ["6001P", "6252O"],
    planificado: { "6001P": [4, 4], "6252O": [4, 4] },
    regado: { "6001P": [reg(4), reg(4.1)], "6252O": [null, reg(3)] },
  });
  return construirSeccionRiego({
    indicadores: indicadores(comp, info),
    tendencia: [],
    riegoLargoAtrasados: [{ bloqueId: "6001P", diasAtraso: 3 }],
    margenPct: 6,
    simulado: true,
    bloquesTotal: 2,
  });
}

describe("sección de riego del resumen", () => {
  const s = seccionRiego();

  it("titular, semáforo y KPIs con los números de la comparación", () => {
    expect(s.semaforo).toBe("critico");
    expect(s.titular).toContain("50%");
    expect(s.kpis.find((k) => k.etiqueta === "Riegos no realizados")).toMatchObject({ valor: "1", tono: "critico" });
    expect(s.kpis.find((k) => k.etiqueta === "Riego largo atrasado")).toMatchObject({ valor: "1" });
  });

  it("alertas por bloque crítico y tabla de bloques que requieren atención", () => {
    expect(s.alertas[0]).toMatch(/^Bloque 6252O \(sector 625\): 1 riego no realizado/);
    expect(s.tablas.map((t) => t.titulo)).toEqual(["Cumplimiento por sector", "Bloques que requieren atención"]);
  });
});

describe("sección de clima", () => {
  it("sin datos de estación usa la ETo histórica y queda sin_datos", () => {
    const c = construirSeccionClima({
      dias: ["2026-09-14", "2026-09-15", "2026-09-16", "2026-09-17", "2026-09-18", "2026-09-19", "2026-09-20"],
      etoTeorica: [3, 3, 3, 3, 3, 3, 3],
      etoReal: [null, null, null, null, null, null, null],
      lluvia: [0, 0, 0, 0, 0, 0, 0],
    });
    expect(c.semaforo).toBe("sin_datos");
    expect(c.titular).toContain("21");
  });
});

describe("correo del resumen", () => {
  const r: ResumenEjecutivo = {
    campo: { id: "la-redonda", nombre: "La <Redonda>" },
    generadoEn: "2026-09-21T12:00:00.000Z",
    periodo: { lunes: "2026-09-14", desde: "2026-09-14", hasta: "2026-09-20", numero: 38, evaluadoHasta: "2026-09-20" },
    simulado: true,
    secciones: [seccionRiego()],
  };
  const c = correoResumen(r, "https://corpia.test");

  it("asunto con campo y semana, HTML escapado, logo por cid y aviso de simulado", () => {
    expect(c.asunto).toBe("Resumen de riego — La <Redonda> — Semana 38 · 14 sep al 20 sep");
    expect(c.html).toContain("La &lt;Redonda&gt;");
    expect(c.html).not.toContain("La <Redonda>");
    expect(c.html).toContain("cid:logo-corpora");
    expect(c.html).toContain("riego simulado");
    expect(c.texto).toContain("Cumplimiento del plan: 50%");
  });
});

describe("numeroSemanaIso", () => {
  it.each([
    ["2026-01-01", 1],
    ["2025-12-29", 1],
    ["2026-05-04", 19],
    ["2027-01-01", 53],
    ["2026-09-21", 39],
  ])("%s → semana %i", (iso, n) => {
    expect(numeroSemanaIso(iso)).toBe(n);
  });
});
