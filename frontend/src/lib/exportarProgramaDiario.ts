/**
 * Descarga la programación diaria como .xlsx — mismo formato/colores de la
 * hoja "PROGRAMA DIARIO" de origen: nota roja editable arriba, fecha
 * centrada, franjas verdes alternadas, logo de Córpora Agrícola. Usa
 * `exceljs` (no `xlsx`/SheetJS: la edición community no permite estilos).
 */
import "./excelSinEval";
import ExcelJS from "exceljs";
import type { Bloque } from "@/api";
import { fechaCompleta } from "@/lib/semana";
import { logoPng } from "@/lib/logo";
import { prepararExport, ROJO_NOTA, VERDE_BANDA, type TurnoExport } from "./programaDiarioExport";

export async function exportarProgramaDiarioXlsx(
  fecha: string,
  turnos: TurnoExport[],
  bloques: Bloque[],
  campo: string,
  nota: string,
) {
  const { sectoresUsados, filas } = prepararExport(fecha, turnos, bloques);
  const nCols = 1 + sectoresUsados.length + 1; // HRS + sectores + LTS/SG

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Programa diario", { views: [{ showGridLines: false }] });
  ws.columns = [{ width: 9 }, ...sectoresUsados.map(() => ({ width: 11 })), { width: 10 }];

  let fila = 1;
  const logo = await logoPng();
  if (logo) {
    const alto = 44;
    const ancho = (logo.width / logo.height) * alto;
    const imgId = wb.addImage({ base64: logo.dataUrl, extension: "png" });
    ws.addImage(imgId, { tl: { col: 0.15, row: 0.1 }, ext: { width: ancho, height: alto } });
    ws.getRow(1).height = 36;
    fila = 2;
  }

  const filaNota = ws.getRow(fila);
  ws.mergeCells(fila, 1, fila, nCols);
  filaNota.getCell(1).value = nota;
  filaNota.getCell(1).font = { bold: true, color: { argb: "FF" + ROJO_NOTA }, size: 12 };
  filaNota.getCell(1).alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  filaNota.height = Math.max(30, Math.ceil(nota.length / 90) * 16);
  fila++;

  const filaFecha = ws.getRow(fila);
  ws.mergeCells(fila, 1, fila, nCols);
  filaFecha.getCell(1).value = fechaCompleta(fecha);
  filaFecha.getCell(1).font = { bold: true, size: 15 };
  filaFecha.getCell(1).alignment = { horizontal: "center", vertical: "middle" };
  filaFecha.height = 22;
  fila += 2; // deja una fila de aire antes de la tabla

  const filaHead = ws.getRow(fila);
  ["HRS", ...sectoresUsados, "LTS/SG"].forEach((h, i) => {
    const c = filaHead.getCell(i + 1);
    c.value = h;
    c.font = { bold: true };
    c.alignment = { horizontal: "center" };
    c.border = { bottom: { style: "medium" } };
  });
  fila++;

  filas.forEach((f, idx) => {
    if (f.cambioDia) {
      ws.mergeCells(fila, 1, fila, nCols);
      const c = ws.getRow(fila).getCell(1);
      c.value = fechaCompleta(f.cambioDia);
      c.font = { bold: true };
      c.alignment = { horizontal: "center" };
      fila++;
    }
    const r = ws.getRow(fila);
    r.getCell(1).value = f.horaInicio;
    f.porSector.forEach((codigo, i) => {
      r.getCell(2 + i).value = codigo ?? "";
    });
    r.getCell(2 + sectoresUsados.length).value = f.totalLs > 0 ? f.totalLs : "";
    for (let c = 1; c <= nCols; c++) {
      const cell = r.getCell(c);
      cell.alignment = { horizontal: "center" };
      cell.border = {
        top: { style: "hair", color: { argb: "FFD0D0D0" } },
        bottom: { style: "hair", color: { argb: "FFD0D0D0" } },
      };
      if (idx % 2 === 1) cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF" + VERDE_BANDA } };
    }
    fila++;
  });

  const buf = await wb.xlsx.writeBuffer();
  descargar(
    new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    `programa-diario_${campo}_${fecha}.xlsx`,
  );
}

function descargar(blob: Blob, nombre: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombre;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
