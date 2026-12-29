import {
  armarTurnos,
  corteDeCadena,
  diaDeTurno,
  encadenarDias,
  finDelRiego,
  generarProgramaDiario,
  horasDelDia,
  horasDesde,
  ordenarPorHora,
  partidaTras,
  turnosAGuardar,
  turnosDeRiego,
  type DiaPorEncadenar,
} from "./programa-diario.logic";
import { CAUDAL_MAX_LS, TURNOS_BASE } from "../contracts";

const H8 = horasDesde("08:00");
/** Horas en que sale un bloque. */
const horasDe = (res: { turnos: { orden: number; bloques: string[] }[] }, codigo: string, horas = H8) =>
  res.turnos.filter((t) => t.bloques.includes(codigo)).map((t) => horas[t.orden]);

describe("turnosDeRiego", () => {
  it("son las horas completas: la media hora no se anota", () => {
    expect([2, 2.5, 4, 5, 1, 0.5, 2.999999999, null].map(turnosDeRiego)).toEqual([2, 2, 4, 5, 1, 1, 3, 1]);
  });
});

describe("generarProgramaDiario", () => {
  it("un bloque se repite tantas horas seguidas como riega, y recién después entra el siguiente", () => {
    const res = generarProgramaDiario({ "600": ["6001P", "6002P", "6003P"] }, new Map([["6001P", 70], ["6002P", 70], ["6003P", 70]]), H8, {
      "6001P": 2,
      "6002P": 4,
      "6003P": 2.5,
    });
    expect(horasDe(res, "6001P")).toEqual(["08:00", "09:00"]);
    expect(horasDe(res, "6002P")).toEqual(["10:00", "11:00", "12:00", "13:00"]);
    expect(horasDe(res, "6003P")).toEqual(["14:00", "15:00"]);
    expect(res.avisos).toEqual([]);
  });

  it("sin horas en el pedido, una por bloque", () => {
    const res = generarProgramaDiario({ A: ["a1"], B: ["b1"] }, new Map([["a1", 40], ["b1", 40]]));
    expect(res.turnos[0].bloques.sort()).toEqual(["a1", "b1"]);
    expect(res.turnos.slice(1).every((t) => t.bloques.length === 0)).toBe(true);
  });

  it("agrupa los avisos de caudal y los da en orden de hora", () => {
    const res = generarProgramaDiario({ A: ["a1", "a2"] }, new Map([["a1", 10], ["a2", 90]]), H8, { a1: 3, a2: 1 });
    expect(res.avisos).toEqual(["Sobre la meta de 82 L/s: 11:00 (90.0).", "Bajo la meta de 68 L/s: 08:00 a 10:00 (10.0)."]);
  });

  it("un riego que no cabe entero no se corta: se avisa cuál quedó fuera", () => {
    const res = generarProgramaDiario({ A: ["a1", "a2", "a3"] }, new Map([["a1", 70], ["a2", 70], ["a3", 70]]), H8, { a1: 12, a2: 11, a3: 2 });
    expect(horasDe(res, "a1")).toHaveLength(12);
    expect(horasDe(res, "a2")).toHaveLength(11);
    expect(horasDe(res, "a3")).toEqual([]);
    expect(res.avisos).toContain("No caben en las 24 horas del día: a3 (2 h).");
  });

  it("no pierde ni repite horas, no junta dos bloques de un sector, no corta riegos y respeta el caudal (500 días al azar)", () => {
    let s = 7;
    const azar = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let caso = 0; caso < 500; caso++) {
      const sector: Record<string, string> = {};
      const porSector: Record<string, string[]> = {};
      const caudal = new Map<string, number>();
      const horas: Record<string, number> = {};
      for (let k = 0; k < 1 + Math.floor(azar() * 8); k++) {
        porSector[`S${k}`] = Array.from({ length: 1 + Math.floor(azar() * 8) }, (_, i) => `S${k}-${i}`);
        for (const c of porSector[`S${k}`]) {
          sector[c] = `S${k}`;
          caudal.set(c, 4 + azar() * 30);
          horas[c] = 1 + Math.floor(azar() * 9) / 2;
        }
      }
      const res = generarProgramaDiario(porSector, caudal, H8, horas);
      const fuera = new Set(Object.keys(sector).filter((c) => res.avisos.some((a) => a.includes(`${c} (`))));
      for (const t of res.turnos) {
        expect(new Set(t.bloques.map((c) => sector[c])).size).toBe(t.bloques.length);
        expect(t.bloques.reduce((a, c) => a + caudal.get(c)!, 0)).toBeLessThanOrEqual(CAUDAL_MAX_LS + 1e-6);
      }
      for (const c of Object.keys(sector)) {
        const o = res.turnos.filter((t) => t.bloques.includes(c)).map((t) => t.orden);
        expect(o).toHaveLength(fuera.has(c) ? 0 : turnosDeRiego(horas[c]));
        if (o.length) expect(o[o.length - 1] - o[0]).toBe(o.length - 1);
      }
      // Sin huecos: el riego va de corrido desde la primera hora.
      const con = res.turnos.filter((t) => t.bloques.length).map((t) => t.orden);
      expect(con).toEqual(con.map((_, i) => i));
    }
  });
});

describe("un día tras otro", () => {
  const caudal = new Map([["a", 30], ["b", 30], ["c", 30], ["d", 30]]);
  /** Dos equipos con `n` horas cada uno. */
  const dia = (fecha: string, n: number): DiaPorEncadenar => ({
    fecha,
    bloquesPorSector: n ? { "625": ["a", "b"], "650": ["c", "d"] } : {},
    horasPorBloque: { a: Math.floor(n / 2), b: Math.ceil(n / 2), c: Math.floor(n / 2), d: Math.ceil(n / 2) },
  });

  it("17 h desde las 08:00 terminan a la 01:00; las 21 h del día siguiente parten ahí y terminan a las 22:00", () => {
    const [lun, mar, mie] = encadenarDias([dia("2026-12-07", 17), dia("2026-12-08", 21), dia("2026-12-09", 4)], caudal);
    expect(lun.inicio).toBe("08:00");
    expect(finDelRiego(lun.horasConRiego, lun.inicio)).toBe(25 * 60);
    expect(mar.inicio).toBe("01:00");
    expect(finDelRiego(mar.horasConRiego, mar.inicio)).toBe(22 * 60);
    expect(mie.inicio).toBe("08:00"); // el martes terminó antes de medianoche
  });

  it("terminar justo a medianoche no adelanta el día siguiente", () => {
    expect(partidaTras(1440)).toBe("08:00");
    expect(partidaTras(1441)).toBe("00:01");
    expect(partidaTras(null)).toBe("08:00");
  });

  it("la cadena se sigue desde el último día guardado o sin riego", () => {
    const riegos = [dia("2026-12-05", 0), dia("2026-12-06", 17), dia("2026-12-07", 17), dia("2026-12-08", 17)];
    expect(corteDeCadena(riegos, "2026-12-08")).toBe(0);
    expect(corteDeCadena(riegos.slice(1), "2026-12-08")).toBe(-1);
    expect(corteDeCadena([...riegos.slice(1, 2), { ...riegos[2], guardado: { inicio: "08:00", horasConRiego: [] } }, riegos[3]], "2026-12-08")).toBe(1);
  });

  it("un día sin riego corta la cadena", () => {
    const r = encadenarDias([dia("2026-12-07", 20), dia("2026-12-08", 0), dia("2026-12-09", 4)], caudal);
    expect(r.map((d) => d.inicio)).toEqual(["08:00", "04:00", "08:00"]);
  });

  it("lo guardado manda y el día siguiente parte cuando eso termina", () => {
    const guardado = { inicio: "08:00", horasConRiego: ["23:00", "00:00", "01:00", "02:00"] };
    const r = encadenarDias([{ ...dia("2026-12-07", 2), guardado }, dia("2026-12-08", 2)], caudal);
    expect(r[0]).toMatchObject({ origen: "programa", horasConRiego: guardado.horasConRiego });
    expect(r[1]).toMatchObject({ origen: "planificacion", partida: "03:00", horasConRiego: ["03:00", "04:00"] });
  });

  it("un día con el formato anterior termina a más tardar a las 17:00 y no adelanta el siguiente", () => {
    const guardado = { inicio: null, horasConRiego: [...TURNOS_BASE] };
    expect(encadenarDias([{ fecha: "2026-12-07", guardado }, dia("2026-12-08", 2)], caudal)[1].inicio).toBe("08:00");
  });
});

describe("diaDeTurno", () => {
  it("desde las 08:00, la madrugada es del día siguiente", () => {
    expect(["08:00", "23:00", "00:00", "07:00"].map((h) => diaDeTurno(h, "08:00"))).toEqual([0, 0, 1, 1]);
    expect(["01:00", "23:00", "00:00"].map((h) => diaDeTurno(h, "01:00"))).toEqual([0, 0, 1]);
  });
  it("formato anterior: desde las 17:00 es del día antes", () => {
    expect(["17:00", "23:00", "00:00", "16:00"].map((h) => diaDeTurno(h, null))).toEqual([-1, -1, 0, 0]);
  });
});

describe("horasDelDia", () => {
  it("24 horas seguidas desde el inicio", () => {
    expect(horasDelDia([], "08:00")).toEqual(H8);
    expect(H8.slice(15, 18)).toEqual(["23:00", "00:00", "01:00"]);
    expect(new Set(H8).size).toBe(24);
  });

  it("respeta la hora editada de un turno guardado", () => {
    const horas = horasDelDia([{ orden: 1, horaInicio: "09:15" }], "08:00");
    expect(horas.slice(0, 3)).toEqual(["08:00", "09:15", "10:00"]);
  });

  it("los días guardados con los formatos anteriores se siguen viendo igual", () => {
    expect(horasDelDia([{ orden: 15, horaInicio: "08:00" }], null)).toEqual([...TURNOS_BASE]);
    const media = horasDelDia([{ orden: 0, horaInicio: "17:30" }, { orden: 15, horaInicio: "08:30" }], null);
    expect([media[0], media[1], media[23]]).toEqual(["17:30", "18:30", "16:30"]);
  });
});

describe("armarTurnos y turnosAGuardar", () => {
  it("parte de la base y pone los bloques en su turno", () => {
    const t = armarTurnos(H8, [{ orden: 0, bloques: ["a1"] }], "08:00");
    expect(t).toHaveLength(24);
    expect(t[0]).toEqual({ orden: 0, horaInicio: "08:00", bloques: ["a1"] });
    expect(turnosAGuardar(t, "08:00")).toEqual([t[0]]);
  });

  it("cambiar la hora de un turno lo reubica en orden de hora, con sus bloques", () => {
    const b = armarTurnos(H8, [{ orden: 0, horaInicio: "10:30", bloques: ["a1"] }], "08:00");
    expect(b.map((x) => x.horaInicio).slice(0, 4)).toEqual(["09:00", "10:00", "10:30", "11:00"]);
    expect(b[2].bloques).toEqual(["a1"]);
    expect(b.map((x) => x.orden)).toEqual(b.map((_, i) => i));
  });

  it("guardar y volver a leer devuelve lo mismo, con cualquier hora de inicio", () => {
    for (const inicio of [null, "08:00", "01:00", "07:30"]) {
      const base = horasDelDia([], inicio);
      const t = armarTurnos(base, [{ orden: 2, bloques: ["a1"] }, { orden: 3, bloques: ["a1"] }, { orden: 9, horaInicio: base[9].replace(/..$/, "20"), bloques: [] }], inicio);
      const guardado = turnosAGuardar(t, inicio);
      expect(guardado).toHaveLength(3);
      expect(horasDelDia(guardado, inicio)).toEqual(t.map((x) => x.horaInicio));
    }
  });

  it("rechaza horas repetidas o mal escritas", () => {
    expect(() => armarTurnos(H8, [{ orden: 0, horaInicio: "18:00", bloques: [] }], "08:00")).toThrow(/misma hora/);
    expect(() => armarTurnos(H8, [{ orden: 0, horaInicio: "8:00", bloques: [] }], "08:00")).toThrow(/Hora inválida/);
    expect(() => armarTurnos(H8, [{ orden: 0, horaInicio: "25:00", bloques: [] }], "08:00")).toThrow(/Hora inválida/);
  });
});

describe("ordenarPorHora", () => {
  it("ordena desde que parte el día y renumera", () => {
    const filas = [{ orden: 0, horaInicio: "08:00" }, { orden: 1, horaInicio: "23:30" }, { orden: 2, horaInicio: "17:00" }];
    expect(ordenarPorHora(filas, null).map((x) => x.horaInicio)).toEqual(["17:00", "23:30", "08:00"]);
    expect(ordenarPorHora(filas, "08:00").map((x) => x.horaInicio)).toEqual(["08:00", "17:00", "23:30"]);
    expect(ordenarPorHora(filas, "08:00").map((x) => x.orden)).toEqual([0, 1, 2]);
  });
});
