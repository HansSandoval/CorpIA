import { armarTurnos, generarProgramaDiario, horasDelDia, ordenarPorHora } from "./programa-diario.logic";
import { TURNOS_BASE } from "../contracts";

const ORDEN_0830 = TURNOS_BASE.indexOf("08:00");
const ORDEN_1730 = TURNOS_BASE.indexOf("17:00"); // primer turno de la lista, fuera de la ventana conveniente

describe("generarProgramaDiario", () => {
  it("llena primero la ventana conveniente (08:00-16:00), no el orden de TURNOS_BASE", () => {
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
    expect(res.avisos[0]).toMatch(/08:00.*10\.0 L\/s.*bajo la meta de 68/);
  });

  it("avisa (y fuerza igual) cuando un solo bloque ya supera la meta máxima", () => {
    const res = generarProgramaDiario({ A: ["a1"] }, new Map([["a1", 90]]));
    expect(res.turnos[ORDEN_0830].bloques).toEqual(["a1"]); // se asigna igual, no se pierde
    expect(res.avisos[0]).toMatch(/08:00.*90\.0 L\/s.*sobre la meta de 82/);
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
      .map((a) => TURNOS_BASE.findIndex((h) => a.includes(`Turno ${h}:`)))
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
    for (let orden = 0; orden < TURNOS_BASE.length; orden++) {
      if (orden === ORDEN_0830) continue;
      expect(res.turnos[orden].bloques).toEqual([]); // ningún otro turno se usó, ni siquiera de noche
    }
  });
});

describe("generarProgramaDiario con horas propias", () => {
  it("prioriza según la hora que tiene cada turno, no según su posición", () => {
    // El primer turno del día pasa a las 09:15: queda dentro de la ventana conveniente.
    const horas = [...TURNOS_BASE];
    horas[0] = "09:15";
    const res = generarProgramaDiario({ A: ["a1"] }, new Map([["a1", 40]]), horas);
    expect(res.turnos[0].bloques).toEqual(["a1"]);
    expect(res.avisos[0]).toMatch(/Turno 09:15:/);
  });
});

describe("horasDelDia", () => {
  it("sin nada guardado, las 24 horas exactas de base", () => {
    expect(horasDelDia([])).toEqual([...TURNOS_BASE]);
    expect(TURNOS_BASE.every((h) => h.endsWith(":00"))).toBe(true);
  });

  it("respeta la hora editada de un turno guardado", () => {
    const horas = horasDelDia([{ orden: 16, horaInicio: "09:15" }]);
    expect(horas[16]).toBe("09:15");
    expect(horas[15]).toBe("08:00");
  });

  it("un día guardado con las horas de antes (y media) se sigue viendo con ellas", () => {
    const horas = horasDelDia([{ orden: 0, horaInicio: "17:30" }, { orden: 15, horaInicio: "08:30" }]);
    expect(horas[0]).toBe("17:30");
    expect(horas[1]).toBe("18:30"); // el turno no guardado sigue el mismo esquema
    expect(horas[23]).toBe("16:30");
  });
});

describe("armarTurnos", () => {
  it("parte de la base y pone los bloques en su turno", () => {
    const t = armarTurnos(TURNOS_BASE, [{ orden: 15, bloques: ["a1"] }]);
    expect(t).toHaveLength(24);
    expect(t[15]).toEqual({ orden: 15, horaInicio: "08:00", bloques: ["a1"] });
  });

  it("cambiar la hora de un turno lo reubica en orden de hora, con sus bloques", () => {
    // El turno de las 08:00 pasa a las 08:30 pero el de las 09:00 sigue igual: orden intacto.
    const a = armarTurnos(TURNOS_BASE, [{ orden: 15, horaInicio: "08:30", bloques: ["a1"] }]);
    expect(a[15]).toMatchObject({ horaInicio: "08:30", bloques: ["a1"] });
    // El turno de las 08:00 pasa a las 10:30: se corre detrás del de las 10:00.
    const b = armarTurnos(TURNOS_BASE, [{ orden: 15, horaInicio: "10:30", bloques: ["a1"] }]);
    expect(b.map((x) => x.horaInicio).slice(15, 18)).toEqual(["09:00", "10:00", "10:30"]);
    expect(b[17].bloques).toEqual(["a1"]);
    expect(b.map((x) => x.orden)).toEqual(b.map((_, i) => i));
  });

  it("la jornada parte a las 17:00: las 00:30 van después de las 23:00 y antes de las 07:00", () => {
    const t = armarTurnos(TURNOS_BASE, [{ orden: 7, horaInicio: "00:30", bloques: [] }]);
    const horas = t.map((x) => x.horaInicio);
    expect(horas.indexOf("23:00")).toBeLessThan(horas.indexOf("00:30"));
    expect(horas.indexOf("00:30")).toBeLessThan(horas.indexOf("01:00"));
  });

  it("rechaza horas repetidas o mal escritas", () => {
    expect(() => armarTurnos(TURNOS_BASE, [{ orden: 0, horaInicio: "18:00", bloques: [] }])).toThrow(/misma hora/);
    expect(() => armarTurnos(TURNOS_BASE, [{ orden: 0, horaInicio: "8:00", bloques: [] }])).toThrow(/Hora inválida/);
    expect(() => armarTurnos(TURNOS_BASE, [{ orden: 0, horaInicio: "25:00", bloques: [] }])).toThrow(/Hora inválida/);
  });
});

describe("ordenarPorHora", () => {
  it("ordena desde el inicio de la jornada y renumera", () => {
    const r = ordenarPorHora([
      { orden: 0, horaInicio: "08:00" },
      { orden: 1, horaInicio: "23:30" },
      { orden: 2, horaInicio: "17:00" },
    ]);
    expect(r.map((x) => x.horaInicio)).toEqual(["17:00", "23:30", "08:00"]);
    expect(r.map((x) => x.orden)).toEqual([0, 1, 2]);
  });
});
