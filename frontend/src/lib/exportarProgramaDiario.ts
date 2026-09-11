/**
 * Descarga la programación diaria como .xlsx — layout limpio tipo la hoja
 * "PROGRAMA DIARIO" del Excel de origen: una columna por sector (bloque +
 * L/s), una fila por turno, columna de total L/s. A diferencia de la hoja
 * original, es de un solo día (sin las dos fechas encimadas) y sin el quiebre
 * HRS-numérico/hora — acá cada fila ya trae su hora real.
 */
import * as XLSX from "xlsx";
import type { Bloque } from "@/api";
import { SECTORES } from "@/modules/planificacion/planUtils";

export interface TurnoExport {
  horaInicio: string;
  bloques: string[]; // códigos
}

export function exportarProgramaDiario(
  fecha: string,
  turnos: TurnoExport[],
  bloques: Bloque[],
  campo: string,
) {
  const porCodigo = new Map(bloques.map((b) => [b.codigo, b]));
  const sectoresUsados = SECTORES.filter((s) => bloques.some((b) => b.sector === s));

  const encabezado1 = [`Programa diario — ${campo} — ${fecha}`];
  const encabezado2 = ["Hora", ...sectoresUsados.flatMap((s) => [s, "L/s"]), "Total L/s"];

  const filas: (string | number)[][] = turnos.map((t) => {
    const fila: (string | number)[] = [t.horaInicio];
    let total = 0;
    for (const s of sectoresUsados) {
      const codigo = t.bloques.find((c) => porCodigo.get(c)?.sector === s) ?? null;
      const caudal = codigo ? (porCodigo.get(codigo)?.caudalLs ?? 0) : 0;
      if (codigo) total += caudal;
      fila.push(codigo ?? "", codigo ? Math.round(caudal * 100) / 100 : "");
    }
    fila.push(Math.round(total * 100) / 100);
    return fila;
  });

  const aoa: (string | number)[][] = [encabezado1, [], encabezado2, ...filas];
  const hoja = XLSX.utils.aoa_to_sheet(aoa);

  hoja["!merges"] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: encabezado2.length - 1 } }];
  hoja["!cols"] = [{ wch: 8 }, ...sectoresUsados.flatMap(() => [{ wch: 10 }, { wch: 7 }]), { wch: 10 }];

  const libro = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(libro, hoja, "Programa diario");
  XLSX.writeFile(libro, `programa-diario_${campo}_${fecha}.xlsx`);
}
