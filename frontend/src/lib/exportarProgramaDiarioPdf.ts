/**
 * Descarga la programación diaria como .pdf — mismo formato/colores que el
 * export a Excel (`exportarProgramaDiario.ts`): nota roja arriba, fecha
 * centrada, franjas verdes alternadas, logo de Córpora Agrícola.
 *
 * Vertical (igual que la hoja de origen): las 24 filas entran cómodas en
 * una sola página A4. La tabla se estira al ancho completo de la página
 * (columnas con ancho fijo, no el auto-ajuste angosto de jsPDF-autotable) y
 * el texto va en negro puro (no gris) para que se vea bien impreso.
 */
import jsPDF from "jspdf";
import autoTable, { type RowInput } from "jspdf-autotable";
import type { Bloque } from "@/api";
import { fechaCompleta } from "@/lib/semana";
import { logoPng } from "@/lib/logo";
import { prepararExport, ROJO_NOTA, VERDE_BANDA, type TurnoExport } from "./programaDiarioExport";

const hexA = (hex: string): [number, number, number] => [
  parseInt(hex.slice(0, 2), 16),
  parseInt(hex.slice(2, 4), 16),
  parseInt(hex.slice(4, 6), 16),
];
const NEGRO: [number, number, number] = [0, 0, 0];

export async function exportarProgramaDiarioPdf(
  fecha: string,
  turnos: TurnoExport[],
  bloques: Bloque[],
  campo: string,
  nota: string,
) {
  const { sectoresUsados, filas } = prepararExport(fecha, turnos, bloques);
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const anchoPagina = doc.internal.pageSize.getWidth();
  const margen = 34;
  let y = 28;

  const logo = await logoPng();
  if (logo) {
    const alto = 30;
    const ancho = (logo.width / logo.height) * alto;
    doc.addImage(logo.dataUrl, "PNG", margen, y, ancho, alto);
  }
  y += 42;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(11);
  doc.setTextColor(...hexA(ROJO_NOTA));
  const notaLineas = doc.splitTextToSize(nota, anchoPagina - margen * 2);
  doc.text(notaLineas, anchoPagina / 2, y, { align: "center" });
  y += notaLineas.length * 14 + 8;

  doc.setFontSize(14);
  doc.setTextColor(...NEGRO);
  doc.text(fechaCompleta(fecha), anchoPagina / 2, y, { align: "center" });
  y += 14;

  // Ancho fijo para HRS/LTS-SG, el resto se reparte parejo entre sectores —
  // así cada columna queda ancha y legible en vez de apretarse.
  const anchoUsable = anchoPagina - margen * 2;
  const ANCHO_HRS = 46;
  const ANCHO_TOTAL = 56;
  const anchoSector = (anchoUsable - ANCHO_HRS - ANCHO_TOTAL) / sectoresUsados.length;
  const columnStyles: Record<number, { cellWidth: number }> = {
    0: { cellWidth: ANCHO_HRS },
    [sectoresUsados.length + 1]: { cellWidth: ANCHO_TOTAL },
  };
  sectoresUsados.forEach((_, i) => {
    columnStyles[i + 1] = { cellWidth: anchoSector };
  });

  autoTable(doc, {
    startY: y,
    head: [["HRS", ...sectoresUsados, "LTS/SG"]],
    body: filas.flatMap((f): RowInput[] => [
      ...(f.cambioDia
        ? [[{ content: fechaCompleta(f.cambioDia), colSpan: sectoresUsados.length + 2, styles: { fontStyle: "bold" as const, fillColor: [255, 255, 255] as [number, number, number] } }]]
        : []),
      [f.horaInicio, ...f.porSector.map((c) => c ?? ""), f.totalLs > 0 ? f.totalLs.toFixed(1) : ""],
    ]),
    styles: {
      halign: "center",
      valign: "middle",
      fontSize: 10.5,
      textColor: NEGRO,
      lineColor: [120, 120, 120],
      cellPadding: 5,
    },
    headStyles: { fillColor: [255, 255, 255], textColor: NEGRO, fontStyle: "bold", fontSize: 10.5, lineWidth: 0.75 },
    columnStyles,
    tableWidth: anchoUsable,
    alternateRowStyles: { fillColor: hexA(VERDE_BANDA) },
    theme: "grid",
    margin: { left: margen, right: margen },
  });

  doc.save(`programa-diario_${campo}_${fecha}.pdf`);
}
