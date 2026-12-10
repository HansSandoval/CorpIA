/**
 * Horario de la semana en PDF para mandar por WhatsApp, con el formato de la
 * hoja de turnos que ya se usa («SEMANA 39»): arriba quién está de día, de
 * tarde y de noche cada día; abajo las horas de cada persona. Hoja A4
 * horizontal, letra grande y en negro para que se lea bien en el teléfono.
 */
import jsPDF from "jspdf";
import autoTable, { type CellDef, type RowInput } from "jspdf-autotable";
import type { TurnosPersona, TurnosReglas } from "@/api";
import { logoPng } from "@/lib/logo";
import { avisarDescarga } from "./falloDescarga";
import { aHora, aMin, diaSemana, fmtNum, reglasEn, semanaIso, sumar, type DiaTurnos, type FilaPersona } from "./turnos";

const DIAS = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"];
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sept", "oct", "nov", "dic"];
const NEGRO: [number, number, number] = [0, 0, 0];
const ROJO: [number, number, number] = [192, 0, 0];
const CELESTE: [number, number, number] = [221, 235, 247];
const VERDE: [number, number, number] = [146, 208, 80];
const GRIS: [number, number, number] = [110, 110, 110];

const fechaCorta = (f: string) => `${Number(f.slice(8))}-${MESES[Number(f.slice(5, 7)) - 1]}`;

export interface SemanaPdf {
  lunes: string;
  diaDe: Record<string, DiaTurnos>;
  filas: FilaPersona[];
  reglas: TurnosReglas[];
  campo: string;
}

/** Nombre corto para la hoja: el nombre, o nombre + inicial del apellido si se repite. */
function nombresCortos(personas: TurnosPersona[]): Map<string, string> {
  const primero = (p: TurnosPersona) => p.nombre.trim().split(/\s+/)[0];
  const veces = new Map<string, number>();
  for (const p of personas) veces.set(primero(p), (veces.get(primero(p)) ?? 0) + 1);
  return new Map(
    personas.map((p) => {
      const partes = p.nombre.trim().split(/\s+/);
      return [p.id, (veces.get(partes[0]) ?? 0) > 1 && partes[1] ? `${partes[0]} ${partes[1][0]}.` : partes[0]];
    }),
  );
}

export async function exportarSemanaPdf({ lunes, diaDe, filas, reglas, campo }: SemanaPdf): Promise<string> {
  const fechas = Array.from({ length: 7 }, (_, k) => sumar(lunes, k));
  const R = reglasEn(reglas, lunes);
  const corto = nombresCortos(filas.map((f) => f.persona));
  const numero = semanaIso(lunes);

  const doc = new jsPDF({ unit: "pt", format: "a4", orientation: "landscape" });
  const ancho = doc.internal.pageSize.getWidth();
  const margen = 28;
  let y = 24;

  const logo = await logoPng();
  if (logo) {
    const alto = 30;
    doc.addImage(logo.dataUrl, "PNG", margen, y, (logo.width / logo.height) * alto, alto);
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(...NEGRO);
  doc.text(`SEMANA ${numero}`, ancho / 2, y + 14, { align: "center" });
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.text(`${campo} · ${fechaCorta(fechas[0])} al ${fechaCorta(fechas[6])} de ${fechas[6].slice(0, 4)}`, ancho / 2, y + 30, { align: "center" });
  y += 44;

  const rojoDia = (f: string) => diaSemana(f) >= 5 || diaDe[f]?.tipo === "festivo";
  const encabezado: RowInput[] = [
    [{ content: "", styles: { fillColor: [255, 255, 255] } }, ...fechas.map((f) => ({ content: DIAS[diaSemana(f)], styles: { textColor: rojoDia(f) ? ROJO : NEGRO } }))],
    [
      { content: "", styles: { fillColor: [255, 255, 255] } },
      ...fechas.map((f) => ({ content: diaDe[f]?.festivo ? `${fechaCorta(f)}\n${diaDe[f]!.festivo}` : fechaCorta(f), styles: { textColor: rojoDia(f) ? ROJO : NEGRO } })),
    ],
  ];

  // ── quién está de día, de tarde y de noche
  /** Quién está en cada parte del día; `turno` = con bono (va en negrita; la jornada no). */
  const quien = (f: string, que: "dia" | "tarde" | "noche"): { texto: string; turno: boolean }[] => {
    const d = diaDe[f];
    if (!d) return [];
    const nom = (id: string) => corto.get(id) ?? "?";
    if (que === "dia") {
      const jornada = filas.filter((fl) => fl.celdas[f]?.actividad === "jornada").map((fl) => ({ texto: nom(fl.persona.id), turno: false }));
      return [...jornada, ...d.asignado.dia.map((id) => ({ texto: nom(id), turno: true }))];
    }
    if (que === "tarde") {
      const hasta = d.heTarde > 0 ? ` (hasta ${aHora(aMin(R.tardeFin) + d.heTarde * 60)})` : "";
      return d.asignado.tarde.map((id) => ({ texto: `${nom(id)}${hasta}`, turno: true }));
    }
    return d.asignado.noche.map((id) => ({ texto: nom(id), turno: true }));
  };
  const bloque = (titulo: string, horario: string, que: "dia" | "tarde" | "noche"): RowInput[] => {
    const porDia = fechas.map((f) => quien(f, que));
    const filasN = Math.max(1, ...porDia.map((l) => l.length));
    return Array.from({ length: filasN }, (_, i) => {
      const celdas: CellDef[] = porDia.map((l) => ({
        content: l[i]?.texto ?? "",
        styles: { fillColor: i % 2 === 0 ? CELESTE : [255, 255, 255], fontStyle: l[i]?.turno ? "bold" : "normal" },
      }));
      return i === 0
        ? [{ content: `${titulo}\n${horario}`, rowSpan: filasN, styles: { fontStyle: "bold", halign: "left", valign: "middle", fillColor: [255, 255, 255] } }, ...celdas]
        : celdas;
    });
  };
  const cuerpo: RowInput[] = [
    ...bloque("Día", `${R.jornadaInicio} / ${R.jornadaFin}`, "dia"),
    ...bloque("Tarde", `${R.tardeInicio} / ${R.tardeFin}`, "tarde"),
    ...bloque("Noche", `${R.tardeFin} / ${R.nocheFin}`, "noche"),
  ];
  const anchoUsable = ancho - margen * 2;
  const primera = 118;
  const columnas: Record<number, { cellWidth: number }> = { 0: { cellWidth: primera } };
  for (let k = 1; k <= 7; k++) columnas[k] = { cellWidth: (anchoUsable - primera) / 7 };
  const estilos = {
    theme: "grid" as const,
    styles: { fontSize: 11, textColor: NEGRO, lineColor: [60, 60, 60] as [number, number, number], lineWidth: 0.6, cellPadding: 4, halign: "center" as const, valign: "middle" as const },
    headStyles: { fillColor: [255, 255, 255] as [number, number, number], textColor: NEGRO, fontStyle: "bold" as const, fontSize: 11.5 },
    columnStyles: columnas,
    tableWidth: anchoUsable,
    margin: { left: margen, right: margen },
  };
  autoTable(doc, { ...estilos, startY: y, head: encabezado, body: cuerpo });

  // ── horas de cada persona
  const yHoras = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 16;
  const personas = filas.filter(
    (fl) =>
      fl.persona.rotacion ||
      fechas.some((f) => {
        const a = fl.celdas[f]?.actividad;
        return a === "noche" || a === "dia" || a === "tarde";
      }),
  );
  const horasFila = (fl: FilaPersona): RowInput => {
    let total = 0;
    const celdas: CellDef[] = fechas.map((f) => {
      const c = fl.celdas[f];
      const aus = fl.persona.ausencias.find((a) => f >= a.desde && f <= a.hasta);
      if (aus) return { content: (aus.motivo || "ausente").toUpperCase(), styles: { textColor: ROJO, fontSize: 9 } };
      if (!c?.actividad) return { content: "" };
      if (c.actividad === "descanso") return { content: "descanso", styles: { textColor: GRIS, fontSize: 9 } };
      const regla = reglasEn(reglas, f);
      const h = c.c12 ?? c.c55 ?? (c.actividad === "jornada" ? (diaSemana(f) === 4 ? regla.horasJornadaViernes : regla.horasJornada) : 0);
      total += h;
      const turno = c.actividad !== "jornada";
      return { content: fmtNum(h).includes(",") ? fmtNum(h) : `${fmtNum(h)},0`, styles: turno ? { fillColor: VERDE, fontStyle: "bold" } : {} };
    });
    return [{ content: fl.persona.nombre, styles: { halign: "left" } }, ...celdas, { content: fmtNum(total), styles: { fontStyle: "bold" } }];
  };
  const columnasHoras: Record<number, { cellWidth: number }> = { 0: { cellWidth: primera } };
  const anchoTotal = 44;
  for (let k = 1; k <= 7; k++) columnasHoras[k] = { cellWidth: (anchoUsable - primera - anchoTotal) / 7 };
  columnasHoras[8] = { cellWidth: anchoTotal };
  autoTable(doc, {
    ...estilos,
    columnStyles: columnasHoras,
    startY: yHoras,
    head: [
      [
        { content: "", styles: { fillColor: [255, 255, 255] } },
        ...fechas.map((f) => ({ content: DIAS[diaSemana(f)], styles: { textColor: rojoDia(f) ? ROJO : NEGRO } })),
        { content: "horas", styles: {} },
      ],
    ],
    body: personas.map(horasFila),
  });

  const ahora = new Date();
  doc.setFontSize(8.5);
  doc.setTextColor(...GRIS);
  doc.text(
    `Entregado el ${ahora.toLocaleDateString("es-CL")} a las ${ahora.toLocaleTimeString("es-CL", { hour: "2-digit", minute: "2-digit", hour12: false })}`,
    margen,
    doc.internal.pageSize.getHeight() - 16,
  );

  const nombre = `turnos_semana_${numero}_${fechas[6].slice(0, 4)}.pdf`;
  doc.save(nombre);
  avisarDescarga(nombre);
  return nombre;
}
