import { generarPlanAuto, type BloqueAuto, type EntradaAuto } from "./plan-auto.logic";
import type { RiegosSemana } from "../contracts";

// LUN 7 .. DOM 13 sept 2026 — la misma semana usada en el resto del proyecto.
const DIAS = ["2026-09-07", "2026-09-08", "2026-09-09", "2026-09-10", "2026-09-11", "2026-09-12", "2026-09-13"];
const [LUN, MAR, MIE, JUE, VIE, SAB, DOM] = [0, 1, 2, 3, 4, 5, 6];

function bloque(overrides: Partial<BloqueAuto> = {}): BloqueAuto {
  return { id: "b1", zona: "ORIENTE", sector: "600", caudalLs: 10, mmPorRiego: 4, horasNormales: 2, ...overrides };
}

function entrada(overrides: Partial<EntradaAuto> = {}): EntradaAuto {
  return {
    dias: DIAS,
    modo: "frecuencia",
    frecuenciaDias: 3,
    bloques: [bloque()],
    pctReposicion: {},
    etoDia: () => 2,
    ultimoRiego: {},
    riegoLargo: {},
    horasActuales: {},
    origenActual: {},
    ...overrides,
  };
}

describe("generarPlanAuto — modo frecuencia", () => {
  it("riega cada N días desde el ancla, y lo que cae fin de semana se adelanta a viernes", () => {
    // ancla 2026-09-04 (viernes anterior), n=3 -> debería tocar lun(3), jue(6), dom(9)
    // domingo es fin de semana -> se mueve a viernes (que no estaba ocupado).
    const res = generarPlanAuto(entrada({ ultimoRiego: { b1: "2026-09-04" } }));
    const fila = res.horas.b1;
    expect(fila[LUN]).toBe(2);
    expect(fila[JUE]).toBe(2);
    expect(fila[VIE]).toBe(2); // el domingo original, reubicado
    expect(fila[SAB]).toBeNull();
    expect(fila[DOM]).toBeNull();
    expect(res.origen.b1[LUN]).toBe("auto");
    expect(res.origen.b1[VIE]).toBe("auto");
  });

  it("un riego real (origen null + valor) nunca se pisa", () => {
    const res = generarPlanAuto(
      entrada({
        ultimoRiego: { b1: "2026-09-04" },
        horasActuales: { b1: [null, null, null, 3.5, null, null, null] }, // jueves ya regado de verdad
        origenActual: { b1: [null, null, null, null, null, null, null] },
      }),
    );
    expect(res.horas.b1[JUE]).toBe(3.5); // no 2 (lo que pondría el automático)
    expect(res.origen.b1[JUE]).toBeNull();
  });

  it("una celda manual que el automático cambiaría aparece en conflictos", () => {
    const res = generarPlanAuto(
      entrada({
        ultimoRiego: { b1: "2026-09-04" },
        horasActuales: { b1: [5, null, null, null, null, null, null] }, // lunes editado a mano
        origenActual: { b1: ["manual", null, null, null, null, null, null] },
      }),
    );
    expect(res.conflictos).toEqual([{ bloqueId: "b1", dia: LUN }]);
  });

  it("respeta `desde`/`hasta` aunque matemáticamente tocara regar otro día", () => {
    const res = generarPlanAuto(
      entrada({ ultimoRiego: { b1: "2026-09-04" }, desde: "2026-09-10", hasta: "2026-09-13" }),
    );
    expect(res.horas.b1[LUN]).toBeNull(); // fuera de rango, aunque tocaba
    expect(res.horas.b1[JUE]).toBe(2); // dentro de rango
  });

  it("bloquesFiltro deja intactos los bloques no seleccionados", () => {
    const dos = [bloque({ id: "b1" }), bloque({ id: "b2" })];
    const res = generarPlanAuto(
      entrada({
        bloques: dos,
        bloquesFiltro: ["b1"],
        ultimoRiego: { b1: "2026-09-04", b2: "2026-09-04" },
        horasActuales: { b2: [9, 9, 9, 9, 9, 9, 9] },
        origenActual: { b2: ["manual", "manual", "manual", "manual", "manual", "manual", "manual"] },
      }),
    );
    expect(res.horas.b2).toEqual([9, 9, 9, 9, 9, 9, 9]); // sin tocar
    expect(res.horas.b1[LUN]).toBe(2); // sí generado
  });
});

describe("generarPlanAuto — modo histórico", () => {
  it("riega cuando el acumulado de ETo alcanza mmPorRiego, y nunca en fin de semana si hay alternativa", () => {
    // etoDia constante = 2, mmPorRiego = 4 -> dispara cada 2 días.
    const res = generarPlanAuto(
      entrada({
        modo: "historico",
        ultimoRiego: { b1: "2026-09-05" }, // sábado anterior
        etoDia: () => 2,
      }),
    );
    const auto = res.origen.b1.map((o, i) => (o === "auto" ? i : null)).filter((x) => x !== null);
    expect(auto.length).toBeGreaterThan(0);
    expect(auto).not.toContain(SAB);
    expect(auto).not.toContain(DOM);
  });

  it("sin ETo para un día, no inventa riego (corta el camino)", () => {
    const res = generarPlanAuto(
      entrada({
        modo: "historico",
        ultimoRiego: { b1: "2026-09-05" },
        etoDia: (iso) => (iso === "2026-09-07" ? null : 2), // corta justo al llegar a la semana
      }),
    );
    expect(res.origen.b1.every((o) => o !== "auto")).toBe(true);
  });
});

describe("generarPlanAuto — riego largo", () => {
  it("marca riegoLargoDia y dobla las horas cuando `proximo` cae en la semana", () => {
    const res = generarPlanAuto(
      entrada({
        ultimoRiego: {},
        riegoLargo: { b1: { proximo: "2026-09-09", horas: null } }, // miércoles
      }),
    );
    expect(res.riegoLargoDia.b1).toBe(MIE);
    expect(res.horas.b1[MIE]).toBe(4); // horasNormales(2) * 2
    expect(res.origen.b1[MIE]).toBe("auto");
  });

  it("sin `proximo`, riegoLargoDia queda null", () => {
    const res = generarPlanAuto(entrada({ riegoLargo: { b1: { proximo: null, horas: null } } }));
    expect(res.riegoLargoDia.b1).toBeNull();
  });
});

describe("generarPlanAuto — riegos por semana", () => {
  const SECTORES = ["600", "625", "650", "675", "700", "725", "750"];
  const bloques = SECTORES.flatMap((sector) =>
    (["ORIENTE", "PONIENTE"] as const).flatMap((zona) => [1, 2, 3].map((n) => bloque({ id: `${sector}${n}${zona[0]}`, zona, sector }))),
  );
  const generar = (riegosSemana: RiegosSemana, x: Partial<EntradaAuto> = {}) =>
    generarPlanAuto(entrada({ modo: "semanal", riegosSemana, bloques, ...x }));
  const dias = (fila: (number | null)[]) => fila.flatMap((h, d) => (h ? [d] : []));
  /** Racha más larga sin riego si la semana se repite. */
  const racha = (fila: (number | null)[]) => {
    let max = 0, n = 0;
    for (const h of [...fila, ...fila]) max = Math.max(max, (n = h ? 0 : n + 1));
    return max;
  };

  it("cada zona lleva sus riegos y nunca más de un día seco seguido, tampoco de una semana a otra", () => {
    for (const oriente of [4, 5, 6, 7]) {
      const res = generar({ oriente, poniente: 7, maxSecos: 1 });
      for (const b of bloques) {
        expect(dias(res.horas[b.id])).toHaveLength(b.zona === "ORIENTE" ? oriente : 7);
        expect(racha(res.horas[b.id])).toBeLessThanOrEqual(1);
      }
    }
  });

  it("un sector descansa junto y los descansos se reparten: con 6 riegos, un sector por día", () => {
    const res = generar({ oriente: 6, poniente: 7, maxSecos: 1 });
    const descanso = (s: string) => [1, 2, 3].map((n) => res.horas[`${s}${n}O`].findIndex((h) => h == null));
    for (const s of SECTORES) expect(new Set(descanso(s)).size).toBe(1);
    expect(SECTORES.map((s) => descanso(s)[0]).sort()).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it("cada bloque puede llevar sus propios días, aunque sea de la otra zona", () => {
    const propios = { "6251O": 7, "6502O": 5, "7001P": 6 };
    const res = generar({ oriente: 6, poniente: 7, maxSecos: 1, bloques: propios });
    for (const b of bloques) {
      const n = (propios as Record<string, number>)[b.id] ?? (b.zona === "ORIENTE" ? 6 : 7);
      expect(dias(res.horas[b.id])).toHaveLength(n);
      expect(racha(res.horas[b.id])).toBeLessThanOrEqual(1);
    }
    // En un sector, los que llevan los mismos días descansan juntos, sean de Oriente o Poniente.
    expect(dias(res.horas["7001P"])).toEqual(dias(res.horas["7001O"]));
  });

  it("con dos días secos permitidos alcanzan 3 riegos", () => {
    const res = generar({ oriente: 3, poniente: 3, maxSecos: 2 });
    for (const b of bloques) {
      expect(dias(res.horas[b.id])).toHaveLength(3);
      expect(racha(res.horas[b.id])).toBeLessThanOrEqual(2);
    }
  });

  it("si el bloque no regó el domingo, no descansa el lunes", () => {
    const ultimoRiego = Object.fromEntries(bloques.map((b) => [b.id, "2026-09-05"])); // sábado
    const res = generar({ oriente: 6, poniente: 6, maxSecos: 1 }, { ultimoRiego });
    for (const b of bloques) {
      expect(res.horas[b.id][LUN]).toBe(2);
      expect(dias(res.horas[b.id])).toHaveLength(6);
    }
  });

  it("conserva lo regado y lo cuenta; el riego largo entra en uno de los riegos", () => {
    const res = generar(
      { oriente: 5, poniente: 5, maxSecos: 1 },
      {
        horasActuales: { "6001O": [3, null, null, null, null, null, null] },
        riegoLargo: { "6001O": { proximo: DIAS[MIE], horas: 5 } },
      },
    );
    expect(res.horas["6001O"][LUN]).toBe(3);
    expect(res.origen["6001O"][LUN]).toBeNull();
    expect(res.horas["6001O"][MIE]).toBe(5);
    expect(dias(res.horas["6001O"])).toHaveLength(5);
    expect(racha(res.horas["6001O"].slice(0, 7))).toBeLessThanOrEqual(1);
  });

  it("solo toca el rango y los bloques pedidos", () => {
    const res = generar({ oriente: 6, poniente: 6, maxSecos: 1 }, { desde: DIAS[JUE], bloquesFiltro: ["6001O"] });
    expect(res.horas["6001O"].slice(0, 3)).toEqual([null, null, null]);
    expect(dias(res.horas["6001O"]).length).toBeGreaterThanOrEqual(3);
    expect(res.horas["6251O"]).toEqual([null, null, null, null, null, null, null]);
    expect([VIE, SAB, DOM, MAR].length).toBe(4);
  });
});
