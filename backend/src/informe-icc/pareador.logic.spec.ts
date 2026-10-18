import { prepararCatalogo } from "./catalogo";
import type { EventoIcc } from "./modelo";
import { horasReales, jornadaDe, parear } from "./pareador.logic";
import { parsearEvento } from "./parser.logic";

const catalogo = prepararCatalogo();
const ev = (texto: string, fila: number, ts: string): EventoIcc => parsearEvento({ fila, ts, evento: texto, falla: "" }, catalogo);
const P = "Programa de Irrigacion";
/** Día calendario, como la app de escritorio. */
const CALENDARIO = null;

describe("re-anuncios", () => {
  it("varios 'inicio' sin 'finalizo' son un solo ciclo y se conserva el primer Agua Restante", () => {
    const { ciclos, anomalias } = parear(
      [
        ev(`${P} 650 6501o inicio. Agua Restante: 2:00:00`, 2, "2026-07-09T22:00:00"),
        ev(`${P} 650 6501o inicio. Agua Restante: 5:00:00`, 3, "2026-07-09T22:10:00"),
        ev(`${P} 650 6501o finalizo. Agua Restante: 0:00:00. Caudal: 60,0 m³/h Flujo Expectativo 60,0 m³/h`, 4, "2026-07-10T01:00:00"),
      ],
      CALENDARIO,
    );
    expect(ciclos).toHaveLength(1);
    expect(ciclos[0].reanuncios).toBe(1);
    expect(ciclos[0].restanteInicioSeg).toBe(7200); // el primero, no el mayor
    expect(horasReales(ciclos[0])).toBe(2); // no 5
    expect(anomalias.map((a) => a.clase)).toEqual(["reanuncio", "recarga_intra_ciclo"]);
  });
});

describe("riegos que el informe trae a medias", () => {
  it("un inicio sin finalizo no se descarta ni se le inventan horas", () => {
    const { ciclos } = parear([ev(`${P} 725 7251o inicio. Agua Restante: 2:00:00`, 2, "2026-07-09T22:00:00")], CALENDARIO);
    expect(ciclos).toHaveLength(1);
    expect(ciclos[0].cierre).toBe("sin_cierre");
    expect(horasReales(ciclos[0])).toBeNull();
  });

  it("un finalizo sin inicio tampoco", () => {
    const { ciclos } = parear(
      [ev(`${P} 725 7251o finalizo. Agua Restante: 0:00:00. Caudal: 45,7 m³/h Flujo Expectativo 40,6 m³/h`, 2, "2026-07-10T01:00:00")],
      CALENDARIO,
    );
    expect(ciclos).toHaveLength(1);
    expect(ciclos[0].cierre).toBe("sin_inicio");
    expect(ciclos[0].caudalM3h).toBe(45.7);
    expect(horasReales(ciclos[0])).toBeNull();
  });

  it("el ciclo partido entre dos informes se arma solo al juntar sus eventos", () => {
    const informe1 = [ev(`${P} 700 7001o inicio. Agua Restante: 2:00:00`, 2, "2026-07-09T23:00:00")];
    const informe2 = [
      ev(`${P} 700 7001o finalizo. Agua Restante: 0:22:50. Caudal: 35,27 m³/h Flujo Expectativo 42,47 m³/h`, 2, "2026-07-10T06:38:00"),
    ];
    expect(parear(informe1, CALENDARIO).ciclos[0].cierre).toBe("sin_cierre");

    const juntos = parear([...informe1, ...informe2], CALENDARIO).ciclos;
    expect(juntos).toHaveLength(1);
    expect(juntos[0].cierre).toBe("cerrado");
    expect(horasReales(juntos[0])).toBeCloseTo(1.6194, 4);
  });
});

describe("finalizo que nunca llegó", () => {
  // Caso real (6001P): el inicio del 26-abr quedó sin finalizo y el riego del
  // 6-may terminaba cargado al 26-abr, dejando al 6-may con la mitad de sus horas.
  const eventos = [
    ev(`${P} 600 6001p inicio. Agua Restante: 2:00:00`, 1, "2026-04-26T10:49:54"),
    ev(`${P} 600 6001p inicio. Agua Restante: 2:00:00`, 2, "2026-05-06T12:39:31"),
    ev(`${P} 600 6001p finalizo. Agua Restante: 0:00:00. Caudal: 65,3 m³/h Flujo Expectativo 0,0 m³/h`, 3, "2026-05-06T14:39:31"),
  ];

  it("un inicio de días después no es re-anuncio del ciclo viejo: abre un riego nuevo", () => {
    const { ciclos, anomalias } = parear(eventos, CALENDARIO, { maxHorasAbierto: 24 });
    expect(ciclos.map((c) => [c.jornada, c.cierre, horasReales(c)])).toEqual([
      ["2026-04-26", "sin_cierre", null],
      ["2026-05-06", "cerrado", 2],
    ]);
    expect(ciclos[1].reanuncios).toBe(0);
    expect(anomalias.map((a) => a.clase)).toEqual(["huerfano"]);
  });

  it("un finalizo que llega días después tampoco cierra el ciclo viejo", () => {
    const { ciclos } = parear([eventos[0], eventos[2]], CALENDARIO, { maxHorasAbierto: 24 });
    expect(ciclos.map((c) => [c.jornada, c.cierre])).toEqual([
      ["2026-04-26", "sin_cierre"],
      ["2026-05-06", "sin_inicio"],
    ]);
  });

  it("dentro del plazo, un inicio repetido sigue siendo re-anuncio", () => {
    const cerca = [eventos[0], ev(`${P} 600 6001p inicio. Agua Restante: 2:00:00`, 2, "2026-04-26T18:00:00")];
    expect(parear(cerca, CALENDARIO, { maxHorasAbierto: 24 }).ciclos).toHaveLength(1);
  });

  it("sin plazo se comporta como la app de escritorio", () => {
    const { ciclos } = parear(eventos, CALENDARIO);
    expect(ciclos.map((c) => [c.jornada, c.reanuncios])).toEqual([["2026-04-26", 1]]);
  });
});

describe("riego cortado y retomado", () => {
  const cortado = (restanteReinicio: string, tsReinicio: string) => [
    ev(`${P} 600 6006p inicio. Agua Restante: 2:00:00`, 1, "2026-07-08T09:39:08"),
    ev(`${P} 600 6006p finalizo. Agua Restante: 1:00:41. Caudal: 38,4 m³/h Flujo Expectativo 0,0 m³/h`, 2, "2026-07-08T23:38:52"),
    ev(`${P} 600 6006p inicio. Agua Restante: ${restanteReinicio}`, 3, tsReinicio),
    ev(`${P} 600 6006p finalizo. Agua Restante: 0:00:00. Caudal: 32,6 m³/h Flujo Expectativo 0,0 m³/h`, 4, "2026-07-09T01:32:10"),
  ];

  it("si retoma exactamente donde quedó, se cuenta en la jornada en que empezó", () => {
    const { ciclos, anomalias } = parear(cortado("1:00:41", "2026-07-09T00:31:29"), CALENDARIO);
    expect(ciclos.map((c) => c.jornada)).toEqual(["2026-07-08", "2026-07-08"]);
    expect(ciclos.reduce((a, c) => a + (horasReales(c) ?? 0), 0)).toBeCloseTo(2, 4);
    expect(ciclos[1].observaciones[0]).toContain("retomó");
    expect(anomalias.some((a) => a.clase === "recarga_entre_ciclos")).toBe(false);
  });

  it("si el contador no calza es otro riego y conserva su propio día", () => {
    const { ciclos } = parear(cortado("2:00:00", "2026-07-09T00:30:00"), CALENDARIO);
    expect(ciclos.map((c) => c.jornada)).toEqual(["2026-07-08", "2026-07-09"]);
  });

  it("si retoma una semana después no se junta aunque el contador calce", () => {
    const eventos = cortado("1:00:41", "2026-07-15T00:31:29");
    eventos[3] = ev(`${P} 600 6006p finalizo. Agua Restante: 0:00:00`, 4, "2026-07-15T01:32:10");
    expect(parear(eventos, CALENDARIO).ciclos.map((c) => c.jornada)).toEqual(["2026-07-08", "2026-07-15"]);
  });
});

describe("jornada", () => {
  it("sin corte es el día calendario del evento", () => {
    expect(jornadaDe("2026-07-09T22:21:00", null)).toBe("2026-07-09");
    expect(jornadaDe("2026-07-10T00:00:00", null)).toBe("2026-07-10");
    expect(jornadaDe(null, null)).toBeNull();
  });

  it("con corte, lo que parte desde esa hora es del día siguiente de la planificación", () => {
    expect(jornadaDe("2026-07-09T16:59:59", "17:00")).toBe("2026-07-09");
    expect(jornadaDe("2026-07-09T17:00:00", "17:00")).toBe("2026-07-10");
    expect(jornadaDe("2026-07-09T22:30:00", "17:00")).toBe("2026-07-10");
    expect(jornadaDe("2026-07-10T03:15:00", "17:00")).toBe("2026-07-10");
    expect(jornadaDe("2026-12-31T23:30:00", "17:00")).toBe("2027-01-01");
  });

  it("un riego que parte a las 22:30 y termina de madrugada queda entero en el día siguiente", () => {
    const { ciclos } = parear(
      [
        ev(`${P} 725 7253o inicio. Agua Restante: 2:30:00`, 2, "2026-07-09T22:29:42"),
        ev(`${P} 725 7253o finalizo. Agua Restante: 0:00:00. Caudal: 34,5 m³/h Flujo Expectativo 39,1 m³/h`, 3, "2026-07-10T00:59:41"),
      ],
      "17:00",
    );
    expect(ciclos[0].jornada).toBe("2026-07-10");
    expect(horasReales(ciclos[0])).toBe(2.5);
  });
});

describe("orden", () => {
  it("con timestamps idénticos desempata por número de fila, venga como venga la lista", () => {
    const eventos = [
      ev(`${P} 625 6254O inicio. Agua Restante: 2:00:00`, 10, "2026-07-09T23:07:38"),
      ev(`${P} 650 6501o inicio. Agua Restante: 2:00:00`, 11, "2026-07-09T23:07:38"),
      ev(`${P} 625 6254O finalizo. Agua Restante: 0:00:00`, 12, "2026-07-10T07:07:52"),
      ev(`${P} 650 6501o finalizo. Agua Restante: 0:00:00`, 13, "2026-07-10T07:07:52"),
    ];
    const claves = (xs: EventoIcc[]) => parear(xs, CALENDARIO).ciclos.map((c) => [c.bloque, c.filaInicio, c.filaFin]);
    expect(claves([...eventos].reverse())).toEqual(claves(eventos));
    expect(claves(eventos)).toEqual([
      ["6254O", 10, 12],
      ["6501O", 11, 13],
    ]);
  });

  it("los eventos de espera y los no clasificados no abren ni cierran ciclos", () => {
    const { ciclos } = parear(
      [
        ev(`${P} 600 6003p inicio. Agua Restante: 2:00:00`, 2, "2026-07-09T08:00:00"),
        ev(`${P} 600 6003p esta en espera por falla de comunicacion. Agua Restante:1:12:30.`, 3, "2026-07-09T08:50:00"),
        ev("texto que nadie entiende", 4, "2026-07-09T09:00:00"),
        ev(`${P} 600 6003p finalizo. Agua Restante: 0:00:00`, 5, "2026-07-09T10:10:00"),
      ],
      CALENDARIO,
    );
    expect(ciclos).toHaveLength(1);
    expect(horasReales(ciclos[0])).toBe(2);
  });
});
