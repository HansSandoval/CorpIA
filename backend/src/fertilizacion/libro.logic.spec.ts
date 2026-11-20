import * as XLSX from "xlsx";
import { codigoBloque, ErrorLibro, leerLibroFertilizacion, unirAplicadoresParecidos } from "./libro.logic";

/** Un libro chico con la misma forma que «Programa fertilizacion 2026-2027.xlsx». */
function libroDePrueba(): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.aoa_to_sheet([
      ["Cuenta", "Bloque", "mm/riego", "Ha", "potasio maximo por riego"],
      [19221, "6001P", 5.34, 2.22, 24],
      [19221, "6002P", 5.34, 1.9, 20],
      [19230, "Bloque 1", 1.33, 7.57, 20],
    ]),
    "BD",
  );
  const prog: unknown[][] = [];
  prog[5] = [null, "Mes", "SULFATO DE AMONIO", "NITRATO DE POTASIO", "NITRATO DE CALCIO", "NITRATO DE AMONIO LIQUIDO", "NovaTec One Eco DMPP (cc/ha)"];
  prog[6] = [null, "Agosto", "-", "-", "-", "-", "-"];
  prog[7] = [null, "Septiembre", "-", 14, "-", 33, 187];
  prog[8] = [null, "Octubre", 20, 23, 22, 55, 580];
  prog[9] = [null, "Enero", 233, 93, 22, "-", 3029];
  prog[10] = [null, "Total", 253, 130, 44, 88, 3796];
  prog[20] = [null, "Mes", "SULFATO DE AMONIO", "AC. FOSFORICO", "NITRATO DE POTASIO", "NITRATO DE MAGNESIO", "NovaTec One Eco DMPP (cc/ha)"];
  prog[21] = [null, "Septiembre", 96, 1, 8, 2.8, 1251];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(prog.map((f) => f ?? [])), "PROGRAMA");
  // Hoja de producto: banda de septiembre desde la columna H (bloque en G, cuenta en F).
  const amonio: unknown[][] = [
    [],
    [null, null, "UNIDAD", 27.5, null, "cuenta", "BLOQUE", "AMONIO SEPTIEMBRE 2026"],
    [null, null, "Há", "TOTAL", null, null, null, "RIEGO ", "REAL", "FECHA", "RESPONSABLE", "RIEGO ", "REAL", "FECHA", "RESPONSABLE"],
    [null, null, 2.22, 61, 30.5, 19221, "6001P", 30, 30, 46273, "felipe", 32, 32, 46291, "daniel"],
    [null, null, 1.9, 52, 26, 19220, "6002P", 30, "28 lt", 46273, "Felipe", 34, null, null, null],
    [null, null, 7.57, 200, 100, 19230, "BLOQUE 1", 100, 100, "confirmar 12-10", "Maecelino"],
    [null, null, 7.57, 200, 100, 19230, "BLOQUE 1", 100, 90, 46280, "marcelino"],
    [null, null, 7.57, 200, 100, 19230, "BLOQUE 1", 100, 90, 46281, "marcelino"],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(amonio), "Amonio");
  return wb;
}

describe("leerLibroFertilizacion", () => {
  const l = leerLibroFertilizacion(libroDePrueba());

  it("lee la temporada, los bloques de BD y pasa los clonales a su código", () => {
    expect(l.anioInicio).toBe(2026);
    expect(l.bd["6001P"]).toEqual({ cuenta: 19221, mm: 5.34, ha: 2.22 });
    expect(l.bd["Proyecto(B1)"]).toEqual({ cuenta: 19230, mm: 1.33, ha: 7.57 });
    expect(codigoBloque("bloque 3")).toBe("Proyecto(B3)");
  });

  it("lee el programa del adulto y del clonal, con el año que corresponde a cada mes", () => {
    expect(l.programa.adulto["2026-09"]).toEqual({ potasio: 14, amonio: 33, dmpp: 187 });
    expect(l.programa.adulto["2026-10"]).toEqual({ sulfato: 20, potasio: 23, calcio: 22, amonio: 55, dmpp: 580 });
    expect(l.programa.adulto["2027-01"]).toEqual({ sulfato: 233, potasio: 93, calcio: 22, dmpp: 3029 });
    expect(l.programa.adulto["2026-08"]).toBeUndefined();
    expect(l.programa.clonal["2026-09"]).toEqual({ sulfato: 96, fosforico: 1, potasio: 8, magnesio: 2.8, dmpp: 1251 });
  });

  it("toma solo los riegos con real, con fecha y aplicador; lo mal escrito queda anotado", () => {
    const de = (b: string) => l.aplicaciones.filter((a) => a.bloque === b);
    expect(de("6001P").map((a) => [a.fecha, a.real, a.aplicador])).toEqual([
      ["2026-09-08", 30, "Felipe"],
      ["2026-09-26", 32, "Daniel"],
    ]);
    expect(de("6002P")).toEqual([{ bloque: "6002P", producto: "amonio", mes: "2026-09", fecha: "2026-09-08", real: 28, aplicador: "Felipe", textoLibro: "28 lt" }]);
    const conTexto = de("Proyecto(B1)").find((a) => a.fecha == null)!;
    expect(conTexto.textoLibro).toBe("confirmar 12-10");
  });

  it("une el aplicador escrito con una letra de diferencia al más frecuente", () => {
    expect(new Set(l.aplicaciones.map((a) => a.aplicador))).toEqual(new Set(["Felipe", "Daniel", "Marcelino"]));
    const xs = [{ aplicador: "Ana" }, { aplicador: "Ana" }, { aplicador: "Ena" }, { aplicador: "Juan" }];
    unirAplicadoresParecidos(xs);
    expect(xs.map((x) => x.aplicador)).toEqual(["Ana", "Ana", "Ana", "Juan"]);
  });

  it("marca la cuenta de las hojas de producto que no es la de BD", () => {
    expect(l.cuentasHoja).toEqual({ "6002P": 19220 });
  });

  it("rechaza un archivo que no es el libro", () => {
    const otro = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(otro, XLSX.utils.aoa_to_sheet([["Tiempo Log", "Evento"]]), "tmp1");
    expect(() => leerLibroFertilizacion(otro)).toThrow(ErrorLibro);
  });
});
