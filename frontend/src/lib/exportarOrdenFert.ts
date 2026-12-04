/**
 * Descarga la orden de fertilización del día como .xlsx, igual a la hoja DOSIS
 * que se usa en la caseta (`202510-30.xlsx`): mismos colores, fuentes, anchos y
 * alto de filas (las filas de datos las ajusta Excel a su letra, como en el
 * original; la franja y el pie tienen alto fijo). Los colores son los del tema del original (énfasis 5 con matiz
 * −50 % y +80 %), escritos como RGB para que se vean igual en cualquier Excel.
 * Una franja oscura separa los turnos de hora, como en la orden original.
 * Usa `exceljs`, como el programa diario.
 */
import "./excelSinEval";
import ExcelJS from "exceljs";

export interface FilaOrdenExport {
  /** Hora del turno: solo agrupa (cada cambio de hora deja una franja oscura). */
  hora: string;
  cuenta: number | null;
  bloque: string;
  producto: string;
  dosis: string;
  real: string;
  aplicador: string;
}

const OSCURO = "FF50164A";
const CLARO = "FFF2CFEE";
const BLANCO = "FFFFFFFF";
const NEGRO = "FF000000";
const FUENTE = "Aptos Narrow";

const COLUMNAS = ["CUENTA", "BLOQUE", "PRODUCTO", "DOSIS", "REAL APLICADO", "APLICADOR", "FECHA", "FORMULARIO"];
const ANCHOS = [10.71, 11.86, 17.71, 11.43, 20.71, 16.14, 10.43, 18.43];
/** Tamaño de letra de cada columna en las filas de datos. */
const LETRA = [11, 12, 12, 12, 11, 11, 11, 11];

/**
 * Alto fijo de fila. Excel muestra a 0,8 el alto que escribe exceljs en una fila
 * sin letra propia (medido: 15 → 12): se compensa para que quede como el original.
 */
const altoFijo = (pt: number) => pt / 0.8;

const relleno = (argb: string): ExcelJS.Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb } });
const fino: ExcelJS.Border = { style: "thin", color: { argb: NEGRO } };
const bordes: Partial<ExcelJS.Borders> = { top: fino, left: fino, bottom: fino, right: fino };

/** Como se escribe en la caseta: 6004p, 7501o (el código del Clonal va tal cual). */
const codigoCaseta = (c: string) => (/^\d{4}[OP]$/.test(c) ? c.slice(0, 4) + c.slice(4).toLowerCase() : c);

/** El libro de la orden, sin descargarlo (lo usan la descarga y las pruebas). */
export function construirOrdenFert(fecha: string, filas: FilaOrdenExport[]): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("DOSIS", {
    pageSetup: { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0, paperSize: 9 },
  });
  ws.columns = ANCHOS.map((width) => ({ width }));

  // Título
  ws.mergeCells(1, 1, 1, 8);
  const titulo = ws.getCell(1, 1);
  titulo.value = "FUNDO LA REDONDA - FERTILIZACION";
  titulo.font = { name: FUENTE, size: 20, bold: true, color: { argb: BLANCO } };
  titulo.alignment = { horizontal: "center", vertical: "middle" };
  for (let c = 1; c <= 8; c++) ws.getCell(1, c).fill = relleno(OSCURO);

  // Encabezado
  const cab = ws.getRow(2);
  COLUMNAS.forEach((texto, i) => {
    const celda = cab.getCell(i + 1);
    celda.value = texto;
    celda.font = { name: FUENTE, size: 14, bold: true, color: { argb: NEGRO } };
    celda.fill = relleno(CLARO);
    celda.alignment = { horizontal: "center", vertical: "middle" };
    celda.border = bordes;
  });

  // Filas: lila en las filas impares de la hoja y blanco en las pares, como el original.
  const dia = `${fecha.slice(8, 10)}-${fecha.slice(5, 7)}-${fecha.slice(0, 4)}`;
  let r = 3;
  filas.forEach((f, i) => {
    if (i > 0 && f.hora !== filas[i - 1].hora) {
      const sep = ws.getRow(r++);
      sep.height = altoFijo(15);
      for (let c = 1; c <= 8; c++) {
        const celda = sep.getCell(c);
        celda.fill = relleno(OSCURO);
        celda.border = bordes;
      }
    }
    const fila = ws.getRow(r);
    const valores = [f.cuenta ?? "", codigoCaseta(f.bloque), f.producto, f.dosis, f.real, f.aplicador, f.real ? dia : "", ""];
    valores.forEach((v, c) => {
      const celda = fila.getCell(c + 1);
      celda.value = v;
      celda.font = { name: FUENTE, size: LETRA[c], color: { argb: NEGRO } };
      celda.fill = relleno(r % 2 === 1 ? CLARO : BLANCO);
      celda.alignment = { horizontal: "center", vertical: "middle", wrapText: c === 5 };
      celda.border = bordes;
    });
    r++;
  });

  // Pie (dos filas combinadas, como el original)
  ws.mergeCells(r, 1, r + 1, 8);
  const pie = ws.getCell(r, 1);
  pie.value = "RECORDAR ENVIAR FORMULARIOS DE STOCK Y DE APLICACIÓN DE PRODUCTO";
  pie.font = { name: FUENTE, size: 18, bold: true, italic: true, color: { argb: BLANCO } };
  pie.alignment = { horizontal: "center", vertical: "middle" };
  for (let c = 1; c <= 8; c++) {
    ws.getCell(r, c).fill = relleno(OSCURO);
    ws.getCell(r + 1, c).fill = relleno(OSCURO);
  }
  ws.getRow(r).height = altoFijo(15);
  ws.getRow(r + 1).height = altoFijo(15.75);
  return wb;
}

export async function exportarOrdenFert(fecha: string, filas: FilaOrdenExport[]) {
  const buf = await construirOrdenFert(fecha, filas).xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `fertilizacion_${fecha}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
