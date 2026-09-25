/**
 * PDF del resumen ejecutivo (A4 vertical). Se dibuja desde el modelo
 * genérico de secciones — KPIs, alertas, series y tablas — así cualquier
 * sección nueva (fertilización…) sale en el PDF sin tocar este archivo.
 */
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import type { ResumenEjecutivo, SeccionResumen, Semaforo, SerieReporte, TonoReporte } from "@/api";
import { logoPng } from "@/lib/logo";
import { fechaLarga } from "@/lib/semana";

type RGB = [number, number, number];
const rgb = (hex: string): RGB => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];

const C = {
  navy: rgb("#22397A"),
  navyDeep: rgb("#172A5E"),
  verde: rgb("#2E7A47"),
  ink: rgb("#15213F"),
  inkSoft: rgb("#3B4763"),
  muted: rgb("#66728A"),
  line: rgb("#D6DDE8"),
  lineSoft: rgb("#E7ECF3"),
  bg: rgb("#EEF1F6"),
  gris: rgb("#C3CCDB"),
  blanco: [255, 255, 255] as RGB,
};
const TONO: Record<TonoReporte, { fg: RGB; bg: RGB }> = {
  ok: { fg: rgb("#2E7A47"), bg: rgb("#E0EFE5") },
  atencion: { fg: rgb("#A06A22"), bg: rgb("#F3E8D6") },
  critico: { fg: rgb("#BB3E1E"), bg: rgb("#F6E1D9") },
  neutro: { fg: rgb("#3B4763"), bg: rgb("#EEF1F6") },
};
const SEMAFORO: Record<Semaforo, { tono: TonoReporte; texto: string }> = {
  ok: { tono: "ok", texto: "EN REGLA" },
  atencion: { tono: "atencion", texto: "ATENCIÓN" },
  critico: { tono: "critico", texto: "CRÍTICO" },
  sin_datos: { tono: "neutro", texto: "SIN DATOS" },
};

const MARGEN = 36;

/**
 * Las fuentes estándar del PDF (WinAnsi) no traen el signo menos tipográfico
 * (U+2212) ni algunos símbolos: se reemplazan por equivalentes que sí existen.
 */
function paraPdf<T>(x: T): T {
  return JSON.parse(JSON.stringify(x).replace(/−/g, "-").replace(/ | /g, " ")) as T;
}

export async function descargarResumenPdf(resumen: ResumenEjecutivo): Promise<void> {
  const r = paraPdf(resumen);
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const ancho = W - MARGEN * 2;
  const logo = await logoPng();

  /* ---------------- encabezado */
  doc.setFillColor(...C.navy);
  doc.rect(0, 0, W, 86, "F");
  doc.setFillColor(...C.verde);
  doc.rect(0, 86, W, 4, "F");
  if (logo) {
    const alto = 46;
    const anchoLogo = (logo.width / logo.height) * alto;
    doc.setFillColor(...C.blanco);
    doc.roundedRect(MARGEN - 6, 20, anchoLogo + 12, alto + 0, 5, 5, "F");
    doc.addImage(logo.dataUrl, "PNG", MARGEN, 20, anchoLogo, alto);
  }
  doc.setTextColor(...C.blanco);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text("RESUMEN EJECUTIVO", W - MARGEN, 30, { align: "right", charSpace: 0.8 });
  doc.setFont("helvetica", "bold");
  doc.setFontSize(17);
  doc.text(r.campo.nombre, W - MARGEN, 50, { align: "right" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.text(`Semana ${r.periodo.numero} · ${fechaLarga(r.periodo.desde)} – ${fechaLarga(r.periodo.hasta)}`, W - MARGEN, 66, {
    align: "right",
  });

  let y = 108;
  doc.setTextColor(...C.muted);
  doc.setFontSize(8.5);
  doc.text(`Evaluado hasta el ${fechaLarga(r.periodo.evaluadoHasta)} · margen de precisión ±6% sobre lo planificado`, MARGEN, y);
  if (r.simulado) {
    y += 14;
    const t = TONO.atencion;
    doc.setFillColor(...t.bg);
    doc.roundedRect(MARGEN, y - 9, ancho, 16, 3, 3, "F");
    doc.setTextColor(...t.fg);
    doc.text("Incluye riego simulado: aún no hay datos reales del controlador para parte del período.", MARGEN + 8, y + 2);
  }
  y += 22;

  /* ---------------- secciones */
  for (const s of r.secciones) y = seccion(doc, s, y, W, H, ancho);

  /* ---------------- pie en todas las páginas */
  const paginas = doc.getNumberOfPages();
  const generado = new Date(r.generadoEn).toLocaleString("es-CL", { dateStyle: "short", timeStyle: "short" });
  for (let p = 1; p <= paginas; p++) {
    doc.setPage(p);
    doc.setDrawColor(...C.line);
    doc.line(MARGEN, H - 30, W - MARGEN, H - 30);
    doc.setFontSize(7.5);
    doc.setTextColor(...C.muted);
    doc.text(`CorpIA · Córpora Agrícola · generado ${generado}`, MARGEN, H - 18);
    doc.text(`Página ${p} de ${paginas}`, W - MARGEN, H - 18, { align: "right" });
  }

  doc.save(`resumen-${r.campo.id}-semana-${r.periodo.numero}-${r.periodo.lunes.slice(0, 4)}.pdf`);
}

/** Salta de página si lo que viene (`alto`) no cabe. */
function asegurar(doc: jsPDF, y: number, alto: number, H: number): number {
  if (y + alto <= H - 44) return y;
  doc.addPage();
  return 40;
}

function seccion(doc: jsPDF, s: SeccionResumen, y0: number, W: number, H: number, ancho: number): number {
  let y = asegurar(doc, y0, 120, H);

  // Título + semáforo
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.setTextColor(...C.navy);
  doc.text(s.titulo, MARGEN, y);
  const sem = SEMAFORO[s.semaforo];
  const t = TONO[sem.tono];
  doc.setFontSize(7.5);
  const anchoChip = doc.getTextWidth(sem.texto) + 16;
  doc.setFillColor(...t.bg);
  doc.roundedRect(W - MARGEN - anchoChip, y - 10, anchoChip, 14, 7, 7, "F");
  doc.setTextColor(...t.fg);
  doc.text(sem.texto, W - MARGEN - anchoChip / 2, y - 0.5, { align: "center" });
  y += 8;
  doc.setDrawColor(...C.navy);
  doc.setLineWidth(1.2);
  doc.line(MARGEN, y, MARGEN + 40, y);
  doc.setLineWidth(0.5);
  y += 14;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(...C.inkSoft);
  const titular = doc.splitTextToSize(s.titular, ancho);
  doc.text(titular, MARGEN, y);
  y += titular.length * 12 + 6;

  // KPIs: grilla de 3 columnas
  const cols = 3;
  const gap = 8;
  const kw = (ancho - gap * (cols - 1)) / cols;
  const kh = 56;
  s.kpis.forEach((k, i) => {
    const col = i % cols;
    if (col === 0 && i > 0) y += kh + gap;
    if (col === 0) y = asegurar(doc, y, kh, H);
    const x = MARGEN + col * (kw + gap);
    const tono = TONO[k.tono ?? "neutro"];
    doc.setFillColor(...C.blanco);
    doc.setDrawColor(...C.line);
    doc.roundedRect(x, y, kw, kh, 4, 4, "FD");
    doc.setFillColor(...(k.tono && k.tono !== "neutro" ? tono.fg : C.lineSoft));
    doc.rect(x + 1, y + kh - 3, kw - 2, 2.5, "F");
    doc.setFontSize(7);
    doc.setTextColor(...C.muted);
    doc.text(k.etiqueta.toUpperCase(), x + 9, y + 13, { charSpace: 0.3 });
    doc.setFont("helvetica", "bold");
    doc.setFontSize(16);
    doc.setTextColor(...(k.tono && k.tono !== "neutro" ? tono.fg : C.ink));
    doc.text(k.valor, x + 9, y + 32);
    if (k.unidad) {
      const vw = doc.getTextWidth(k.valor);
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8.5);
      doc.setTextColor(...C.muted);
      doc.text(k.unidad, x + 9 + vw + 4, y + 32);
    }
    doc.setFont("helvetica", "normal");
    if (k.detalle) {
      doc.setFontSize(7.5);
      doc.setTextColor(...C.muted);
      doc.text(doc.splitTextToSize(k.detalle, kw - 18)[0], x + 9, y + 45);
    }
  });
  if (s.kpis.length) y += kh + 14;

  // Alertas
  if (s.alertas.length) {
    doc.setFontSize(9);
    const lineas = s.alertas.flatMap((a) => doc.splitTextToSize(`•  ${a}`, ancho - 20) as string[]);
    const alto = lineas.length * 11.5 + 14;
    y = asegurar(doc, y, alto, H);
    doc.setFillColor(...TONO.atencion.bg);
    doc.roundedRect(MARGEN, y, ancho, alto, 4, 4, "F");
    doc.setTextColor(...C.ink);
    doc.text(lineas, MARGEN + 10, y + 14);
    y += alto + 14;
  }

  // Series: dos por fila si hay más de una
  if (s.series.length) {
    const porFila = s.series.length > 1 ? 2 : 1;
    const sw = (ancho - (porFila - 1) * 14) / porFila;
    const sh = 150;
    for (let i = 0; i < s.series.length; i += porFila) {
      y = asegurar(doc, y, sh + 10, H);
      s.series.slice(i, i + porFila).forEach((serie, j) => grafico(doc, serie, MARGEN + j * (sw + 14), y, sw, sh));
      y += sh + 14;
    }
  }

  // Tablas
  for (const tabla of s.tablas) {
    y = asegurar(doc, y, 60, H);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(...C.ink);
    doc.text(tabla.titulo, MARGEN, y);
    doc.setFont("helvetica", "normal");
    autoTable(doc, {
      startY: y + 6,
      margin: { left: MARGEN, right: MARGEN, bottom: 44 },
      head: [tabla.columnas.map((c) => c.titulo.toUpperCase())],
      body: tabla.filas.map((f) => f.celdas),
      theme: "plain",
      styles: { font: "helvetica", fontSize: 8.5, textColor: C.ink, cellPadding: { top: 4, bottom: 4, left: 6, right: 6 } },
      headStyles: { fontSize: 7, textColor: C.muted, fontStyle: "normal", lineWidth: { bottom: 0.8 }, lineColor: C.line },
      bodyStyles: { lineWidth: { bottom: 0.4 }, lineColor: C.lineSoft },
      columnStyles: Object.fromEntries(tabla.columnas.map((c, i) => [i, { halign: c.alinear === "izq" ? "left" : "right" }])),
      didParseCell: (d) => {
        if (d.section === "head") d.cell.styles.halign = tabla.columnas[d.column.index]?.alinear === "izq" ? "left" : "right";
        if (d.section === "body" && d.column.index === 0) d.cell.styles.fontStyle = "bold";
      },
      didDrawCell: (d) => {
        const tono = tabla.filas[d.row.index]?.tono;
        if (d.section === "body" && d.column.index === 0 && tono && tono !== "neutro") {
          doc.setFillColor(...TONO[tono].fg);
          doc.rect(d.cell.x, d.cell.y + 1, 2.5, d.cell.height - 2, "F");
        }
      },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 18;
  }

  // Separador entre secciones
  y = asegurar(doc, y, 20, H);
  doc.setDrawColor(...C.line);
  doc.line(MARGEN, y - 4, W - MARGEN, y - 4);
  return y + 18;
}

/** Barras verticales (con meta punteada y serie de comparación opcional). */
function grafico(doc: jsPDF, s: SerieReporte, x: number, y: number, w: number, h: number) {
  doc.setFillColor(...C.blanco);
  doc.setDrawColor(...C.line);
  doc.roundedRect(x, y, w, h, 4, 4, "FD");
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...C.ink);
  doc.text(`${s.titulo} (${s.unidad})`, x + 9, y + 14);
  doc.setFont("helvetica", "normal");

  const px = x + 26;
  const py = y + 26;
  const pw = w - 36;
  const ph = h - (s.comparar ? 64 : 50); // con leyenda abajo, más aire bajo el eje
  const vals = s.valores.map((v) => v ?? 0);
  const comp = s.comparar?.valores.map((v) => v ?? 0) ?? [];
  const max = s.unidad === "%" ? 100 : Math.max(1, ...vals, ...comp) * 1.1;
  const yDe = (v: number) => py + ph - (Math.min(v, max) / max) * ph;

  // Ejes y grilla
  doc.setFontSize(6.5);
  doc.setTextColor(...C.muted);
  for (let k = 0; k <= 4; k++) {
    const v = (max / 4) * k;
    const yy = yDe(v);
    doc.setDrawColor(...C.lineSoft);
    doc.line(px, yy, px + pw, yy);
    const etiqueta = v === 0 ? "0" : v.toLocaleString("es-CL", { maximumFractionDigits: v >= 10 ? 0 : 1 });
    doc.text(etiqueta, px - 4, yy + 2, { align: "right" });
  }

  const n = s.etiquetas.length || 1;
  const slot = pw / n;
  const bw = Math.min(s.comparar ? 9 : 16, slot * (s.comparar ? 0.36 : 0.6));
  s.etiquetas.forEach((et, i) => {
    const cx = px + slot * i + slot / 2;
    const v = s.valores[i];
    if (s.comparar) {
      const c = s.comparar.valores[i];
      if (c != null) {
        doc.setFillColor(...C.gris);
        doc.rect(cx - bw - 1, yDe(c), bw, py + ph - yDe(c), "F");
      }
      if (v != null) {
        doc.setFillColor(...C.navy);
        doc.rect(cx + 1, yDe(v), bw, py + ph - yDe(v), "F");
      }
    } else if (v != null) {
      const color = s.meta == null ? C.navy : v >= s.meta ? TONO.ok.fg : v >= s.meta * 0.83 ? TONO.atencion.fg : TONO.critico.fg;
      doc.setFillColor(...color);
      doc.rect(cx - bw / 2, yDe(v), bw, py + ph - yDe(v), "F");
      doc.setFontSize(6.5);
      doc.setTextColor(...C.inkSoft);
      doc.text(Math.round(v).toString(), cx, yDe(v) - 2.5, { align: "center" });
    }
    doc.setFontSize(6.5);
    doc.setTextColor(...C.muted);
    doc.text(et, cx, py + ph + 10, { align: "center" });
  });

  if (s.meta != null) {
    const ym = yDe(s.meta);
    doc.setDrawColor(...C.ink);
    doc.setLineDashPattern([3, 2], 0);
    doc.line(px, ym, px + pw, ym);
    doc.setLineDashPattern([], 0);
    doc.setFontSize(6.5);
    doc.setTextColor(...C.muted);
    doc.text(`meta ${s.meta}${s.unidad}`, px + pw, ym - 3, { align: "right" });
  }
  if (s.comparar) {
    const ly = y + h - 8;
    doc.setFillColor(...C.gris);
    doc.rect(x + 9, ly - 5, 6, 6, "F");
    doc.setFontSize(7);
    doc.setTextColor(...C.muted);
    doc.text(s.comparar.nombre, x + 18, ly);
    const off = x + 18 + doc.getTextWidth(s.comparar.nombre) + 12;
    doc.setFillColor(...C.navy);
    doc.rect(off, ly - 5, 6, 6, "F");
    doc.text(s.nombre ?? "Valor", off + 9, ly);
  }
}
