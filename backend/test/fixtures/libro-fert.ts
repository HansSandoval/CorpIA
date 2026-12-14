import * as XLSX from "xlsx";

/** Un libro chico con la misma forma que «Programa fertilizacion 2026-2027.xlsx». */
export function libroDePrueba(anio = 2026): XLSX.WorkBook {
  /** Las fechas de la hoja (seriales de Excel de 2026), corridas al año pedido. */
  const corrido = Math.round((Date.UTC(anio, 8, 1) - Date.UTC(2026, 8, 1)) / 86_400_000);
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
    [null, null, "UNIDAD", 27.5, null, "cuenta", "BLOQUE", `AMONIO SEPTIEMBRE ${anio}`],
    [null, null, "Há", "TOTAL", null, null, null, "RIEGO ", "REAL", "FECHA", "RESPONSABLE", "RIEGO ", "REAL", "FECHA", "RESPONSABLE"],
    [null, null, 2.22, 61, 30.5, 19221, "6001P", 30, 30, 46273 + corrido, "felipe", 32, 32, 46291 + corrido, "daniel"],
    [null, null, 1.9, 52, 26, 19220, "6002P", 30, "28 lt", 46273 + corrido, "Felipe", 34, null, null, null],
    [null, null, 7.57, 200, 100, 19230, "BLOQUE 1", 100, 100, "confirmar 12-10", "Maecelino"],
    [null, null, 7.57, 200, 100, 19230, "BLOQUE 1", 100, 90, 46280, "marcelino"],
    [null, null, 7.57, 200, 100, 19230, "BLOQUE 1", 100, 90, 46281, "marcelino"],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(amonio), "Amonio");
  return wb;
}
