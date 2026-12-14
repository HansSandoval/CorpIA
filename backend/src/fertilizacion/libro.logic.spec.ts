import * as XLSX from "xlsx";
import { codigoBloque, ErrorLibro, leerLibroFertilizacion, unirAplicadoresParecidos } from "./libro.logic";
import { libroDePrueba } from "../../test/fixtures/libro-fert";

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
