import { generarProgramaDiario } from "./programa-diario.logic";
import { TURNOS_FIJOS } from "../contracts";

const ORDEN_0830 = TURNOS_FIJOS.indexOf("08:30");
const ORDEN_1730 = TURNOS_FIJOS.indexOf("17:30"); // primer turno de la lista, fuera de la ventana conveniente

describe("generarProgramaDiario", () => {
  it("llena primero la ventana conveniente (08:30-16:30), no el orden de TURNOS_FIJOS", () => {
    const caudal = new Map([
      ["a1", 40],
      ["b1", 40],
    ]);
    const res = generarProgramaDiario({ A: ["a1"], B: ["b1"] }, caudal);
    expect(res.turnos[ORDEN_0830].bloques.sort()).toEqual(["a1", "b1"]);
    expect(res.turnos[ORDEN_1730].bloques).toEqual([]); // el "primer" turno de la lista queda vacío
  });

  it("no pasa de un bloque por sector en el mismo turno", () => {
    const caudal = new Map([
      ["a1", 20],
      ["a2", 20],
    ]);
    const res = generarProgramaDiario({ A: ["a1", "a2"] }, caudal);
    for (const t of res.turnos) expect(t.bloques.length).toBeLessThanOrEqual(1);
    // a1 va primero (orden de la cola), a2 al turno siguiente en prioridad.
    expect(res.turnos[ORDEN_0830].bloques).toEqual(["a1"]);
  });

  it("avisa cuando un turno queda bajo la meta mínima", () => {
    const res = generarProgramaDiario({ A: ["a1"] }, new Map([["a1", 10]]));
    expect(res.avisos[0]).toMatch(/08:30.*10\.0 L\/s.*bajo la meta de 68/);
  });

  it("avisa (y fuerza igual) cuando un solo bloque ya supera la meta máxima", () => {
    const res = generarProgramaDiario({ A: ["a1"] }, new Map([["a1", 90]]));
    expect(res.turnos[ORDEN_0830].bloques).toEqual(["a1"]); // se asigna igual, no se pierde
    expect(res.avisos[0]).toMatch(/08:30.*90\.0 L\/s.*sobre la meta de 82/);
  });

  it("no arma un turno que pase la meta máxima si puede evitarlo", () => {
    // 50 + 40 = 90 > 82: no deberían ir juntos en el mismo turno.
    const res = generarProgramaDiario({ A: ["a1"], B: ["b1"] }, new Map([["a1", 50], ["b1", 40]]));
    for (const t of res.turnos) {
      const suma = t.bloques.reduce((s, c) => s + (c === "a1" ? 50 : c === "b1" ? 40 : 0), 0);
      expect(suma).toBeLessThanOrEqual(82);
    }
  });

  it("los avisos salen ordenados por hora, no por orden de llenado", () => {
    // fuerza un aviso en un turno de la ventana conveniente y otro fuera —
    // igual deben quedar en orden cronológico en el array final.
    const caudal = new Map(Array.from({ length: 30 }, (_, i) => [`x${i}`, 5] as const));
    const res = generarProgramaDiario({ A: Array.from({ length: 30 }, (_, i) => `x${i}`) }, caudal);
    const ordenes = res.avisos
      .map((a) => TURNOS_FIJOS.findIndex((h) => a.includes(`Turno ${h}:`)))
      .filter((i) => i >= 0);
    const ordenado = [...ordenes].sort((a, b) => a - b);
    expect(ordenes).toEqual(ordenado);
  });

  it("si sobran bloques después de los 24 turnos, lo dice explícito (no los pierde en silencio)", () => {
    // 7 sectores * 1 bloque = 7 candidatos por turno como máximo; con un solo
    // sector y muchos bloques pendientes, cada turno solo consume 1 -> con
    // más de 24 bloques en un sector, sobran.
    const ids = Array.from({ length: 30 }, (_, i) => `x${i}`);
    const caudal = new Map(ids.map((id) => [id, 5] as const));
    const res = generarProgramaDiario({ A: ids }, caudal);
    expect(res.avisos.some((a) => a.includes("Quedaron 6 bloques sin turno disponible"))).toBe(true);
  });

  it("con un solo turno de sobra (7 sectores, dentro de la meta), no toca la noche — solo el primer turno conveniente", () => {
    const sectores = ["A", "B", "C", "D", "E", "F", "G"];
    const bloquesPorSector = Object.fromEntries(sectores.map((s) => [s, [`${s}1`]]));
    const caudal = new Map(sectores.map((s) => [`${s}1`, 10] as const)); // 7*10=70, dentro de la meta
    const res = generarProgramaDiario(bloquesPorSector, caudal);
    expect(res.turnos[ORDEN_0830].bloques.length).toBe(7); // todo entra junto al primer turno
    for (let orden = 0; orden < TURNOS_FIJOS.length; orden++) {
      if (orden === ORDEN_0830) continue;
      expect(res.turnos[orden].bloques).toEqual([]); // ningún otro turno se usó, ni siquiera de noche
    }
  });
});
