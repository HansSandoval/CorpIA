/**
 * Descarga la hoja de turnos del mes como .xlsx con el formato de «NOVIEMBRE 26»
 * (`turnos personal riego 2026.xlsx`): tres columnas por día (turno 12.000,
 * turno 5.500, horas extra), totales por persona y el pago de CS a DN.
 * Lo calculado va con las mismas fórmulas del original; lo puesto a mano va
 * como valor. En meses de 31 días todo se corre 3 columnas, como en «OCTUBRE 26».
 * Usa `exceljs`, como el programa diario.
 */
import "./excelSinEval";
import ExcelJS from "exceljs";
import type { CampoPagoTurnos, TurnosReglas } from "@/api/types";
import { avisarDescarga } from "./falloDescarga";
import { fmtNum, sumar, type ResultadoTurnos } from "./turnos";

const VERDE = "FF92D050";
const AMARILLO = "FFFFFF00";
const NARANJO = "FFF8CBAD"; // énfasis 2 del tema con matiz +60 %
const CELESTE = "FFBDD7EE"; // énfasis 1 del tema con matiz +60 %
const AZUL = "FF0070C0";
const FMT_HORAS = '_-* #,##0.0_-;\\-* #,##0.0_-;_-* "-"??_-;_-@_-';
const FMT_ENTERO = '_ * #,##0_ ;_ * \\-#,##0_ ;_ * "-"_ ;_ @_ ';
const FMT_DECIMAL = '_ * #,##0.0_ ;_ * \\-#,##0.0_ ;_ * "-"_ ;_ @_ ';
const FMT_BONO = '_(* #,##0_);_(* \\(#,##0\\);_(* "-"??_);_(@_)';
const FMT_PESOS = '_ [$$-340A]* #,##0_ ;_ [$$-340A]* \\-#,##0_ ;_ [$$-340A]* "-"_ ;_ @_ ';
const FMT_BONO_TOTAL = '"$"#,##0_);[Red]\\("$"#,##0\\)';
const DIAS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const MESES = ["ENERO", "FEBRERO", "MARZO", "ABRIL", "MAYO", "JUNIO", "JULIO", "AGOSTO", "SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE"];

type Borde = { left?: Partial<ExcelJS.Border>; right?: Partial<ExcelJS.Border>; top?: Partial<ExcelJS.Border>; bottom?: Partial<ExcelJS.Border> };
const linea = (style: ExcelJS.BorderStyle): Partial<ExcelJS.Border> => ({ style });
const relleno = (argb: string): ExcelJS.Fill => ({ type: "pattern", pattern: "solid", fgColor: { argb } });

/** Celda con fórmula y su resultado ya calculado (Excel igual recalcula al abrir). */
const formula = (f: string, result: number | Date): ExcelJS.CellValue => ({ formula: f, result } as ExcelJS.CellValue);

/** Letra de columna (1 → A). */
export function letra(n: number): string {
  let s = "";
  for (; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** Nombre de la hoja, como en el libro original: «NOVIEMBRE 26». */
export const nombreHoja = (mes: string) => `${MESES[Number(mes.slice(5)) - 1]} ${mes.slice(2, 4)}`;

export function construirTurnos(res: ResultadoTurnos, reglasMes: TurnosReglas): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  wb.calcProperties.fullCalcOnLoad = true;
  const ws = wb.addWorksheet(nombreHoja(res.mes), { views: [{ state: "frozen", xSplit: 2, ySplit: 3 }] });
  ws.properties.defaultRowHeight = 15;

  const n = res.fechas.length;
  const col0 = (i: number) => 3 + 3 * i; // primera columna del día i
  const CO = 3 + 3 * n; // en un mes de 30 días: CO
  const C = (k: number) => CO + k; // CO=0, CP=1, CQ=2, CR=3, CS=4, …
  const L = (k: number) => letra(C(k));
  const [cCO, cCP, cCQ, , cCS, cCT, cCU, cCV, cCW, cCX, cCY, cCZ, cDA, cDB, cDC, cDD, cDE, cDF, cDG, cDH, cDI, cDJ, cDK, cDL, cDM, cDN] = Array.from({ length: 26 }, (_, k) => k);

  // ── anchos
  ws.getColumn(1).width = 1.71;
  ws.getColumn(2).width = 20.29;
  for (let c = 3; c < CO; c++) ws.getColumn(c).width = 6.14;
  const anchos: [number, number][] = [
    [cCO, 10.57], [cCP, 11.29], [cCQ, 11.14], [3, 5.14], [cCS, 20.29], [cCT, 8.71], [cCU, 6.43], [cCV, 10.57], [cCW, 9.57], [cCX, 13.71],
    [cCY, 9.14], [cCZ, 11], [cDA, 13.57], [cDB, 10], [cDC, 10.57], [cDD, 8.71], [cDE, 11.14], [cDF, 10], [cDG, 11], [cDH, 9], [cDI, 12.29],
    [cDJ, 13.71], [cDK, 13.71], [cDL, 11.86], [cDM, 13], [cDN, 17.86],
  ];
  for (const [k, w] of anchos) ws.getColumn(C(k)).width = w;
  ws.getRow(1).height = 27;
  ws.getRow(2).height = 45.75;
  ws.getRow(3).height = 27;

  const fuente = (bold = false): Partial<ExcelJS.Font> => ({ name: "Calibri", size: 11, bold });
  const poner = (r: number, c: number, v: ExcelJS.CellValue, o: { bold?: boolean; fill?: string; fmt?: string; al?: Partial<ExcelJS.Alignment>; borde?: Borde } = {}) => {
    const cell = ws.getCell(r, c);
    cell.value = v;
    cell.font = fuente(o.bold);
    if (o.fill) cell.fill = relleno(o.fill);
    if (o.fmt) cell.numFmt = o.fmt;
    if (o.al) cell.alignment = o.al;
    if (o.borde) cell.border = o.borde as Partial<ExcelJS.Borders>;
    return cell;
  };
  const M = linea("medium");
  const t = linea("thin");

  // ── encabezado de los días
  res.fechas.forEach((f, i) => {
    const c = col0(i);
    ws.mergeCells(1, c, 1, c + 2);
    poner(1, c, DIAS[(new Date(`${f}T12:00:00Z`).getUTCDay() + 6) % 7], { bold: true, al: { horizontal: "center", vertical: "middle" }, borde: { left: M, right: M, top: M } });
    poner(2, c, "turno 12,000", { fill: VERDE, al: { wrapText: true, vertical: "top" }, borde: { left: M } });
    poner(2, c + 1, "turno 5,500", { al: { wrapText: true, vertical: "top" }, borde: { left: M } });
    poner(2, c + 2, "hrs extras", { fill: NARANJO, al: { wrapText: true, vertical: "top" }, borde: { right: M } });
    ws.mergeCells(3, c, 3, c + 2);
    const fecha = new Date(`${f}T00:00:00Z`);
    poner(3, c, i === 0 ? fecha : formula(`${letra(col0(i - 1))}3+1`, fecha), {
      fmt: "mm-dd-yy",
      al: { horizontal: "center", vertical: "middle" },
      borde: { left: M, right: M, bottom: M },
    });
  });

  // ── encabezado de totales y pago
  const encabezado = (k: number, filas: [number, number], texto: string, o: { bold?: boolean; fill?: string; wrap?: boolean } = {}) => {
    const [r1, r2] = filas;
    if (r2 > r1) ws.mergeCells(r1, C(k), r2, C(k));
    poner(r1, C(k), texto, {
      bold: o.bold,
      fill: o.fill,
      al: { horizontal: "center", vertical: "middle", wrapText: o.wrap ?? true },
      borde: { left: M, right: M, top: M, bottom: M },
    });
  };
  poner(1, C(cCO), "cantidad", { borde: { left: M, right: M, top: M } });
  poner(2, C(cCO), "turno ", { fill: VERDE, borde: { left: M, right: M } });
  poner(3, C(cCO), reglasMes.bonoCompleto, { bold: true, fmt: FMT_ENTERO, borde: { left: M, right: M, bottom: M } });
  poner(1, C(cCP), "cantidad", { borde: { left: M, right: M, top: M } });
  poner(2, C(cCP), "turno tarde", { borde: { left: M, right: M } });
  poner(3, C(cCP), reglasMes.bonoTardeHabil, { bold: true, fmt: FMT_ENTERO, borde: { left: M, right: M, bottom: M } });
  poner(1, C(cCQ), "horas ", { borde: { right: M, top: M } });
  poner(3, C(cCQ), "extras", { borde: { right: M, bottom: M } });
  poner(3, C(cCS), "NOMBRE", { bold: true, al: { wrapText: true }, borde: { left: M } });
  poner(2, C(cCT), "horas", { bold: true, fill: NARANJO, al: { horizontal: "left" }, borde: { left: M, right: M, top: M } });
  poner(3, C(cCT), "extras", { bold: true, fill: NARANJO, al: { horizontal: "left" }, borde: { left: M, right: M } });
  encabezado(cCU, [2, 3], "a pagar HE", { bold: true, fill: NARANJO });
  poner(2, C(cCV), "turno", { bold: true, fill: VERDE, al: { horizontal: "left" }, borde: { left: M, right: M, top: M } });
  poner(3, C(cCV), reglasMes.bonoCompleto, { bold: true, fill: VERDE, fmt: FMT_ENTERO, borde: { left: M, right: M } });
  poner(2, C(cCW), "turno", { bold: true, al: { horizontal: "left" }, borde: { left: M, right: M, top: M } });
  poner(3, C(cCW), reglasMes.bonoTardeHabil, { bold: true, fmt: FMT_ENTERO, al: { horizontal: "left" }, borde: { left: M, right: M } });
  poner(2, C(cCX), "BONO ", { bold: true, al: { horizontal: "left", wrapText: true }, borde: { right: M, top: M } });
  poner(3, C(cCX), "TURNOS", { bold: true, al: { horizontal: "left", wrapText: true }, borde: { right: M } });
  poner(3, C(cCY), "% afp ", { bold: true, al: { horizontal: "center", wrapText: true } });
  encabezado(cDA, [1, 3], "Valor bono a pagar liquido", { bold: true });
  encabezado(cDB, [1, 3], "N° COLACION", { bold: true });
  encabezado(cDC, [1, 3], "COLACION $", { bold: true });
  encabezado(cDD, [1, 3], "N° A PAGAR MOV TURNO", { bold: true });
  encabezado(cDE, [1, 3], "MOV TURNO $", { bold: true });
  encabezado(cDF, [1, 3], "N° A PAGAR MOV CONTROL Helada", { bold: true, fill: CELESTE });
  encabezado(cDG, [1, 3], "MOV CONTROL Helada $", { bold: true, fill: CELESTE });
  encabezado(cDH, [1, 3], "N° A PAGAR MOV DIA ", { bold: true });
  encabezado(cDI, [1, 3], "MOV DIA NORMAL $", { bold: true });
  encabezado(cDJ, [1, 3], "Bono Liquido ");
  encabezado(cDK, [1, 3], "%afp+ fonasa ");
  encabezado(cDL, [1, 3], "Imposiciones ");
  encabezado(cDM, [1, 3], "$ imponible ", { fill: AZUL });
  encabezado(cDN, [1, 3], "Nombre del bono ", { wrap: false });

  // ── una fila por persona (la planilla a la izquierda y su pago a la derecha)
  const filaDe = new Map(res.filas.map((fl) => [fl.persona.id, fl]));
  const lista = (r: number, sub: number) => res.fechas.map((_, i) => `${letra(col0(i) + sub)}${r}`).join(",");
  res.pago.forEach((pg, idx) => {
    const r = 4 + idx;
    const p = pg.persona;
    const fl = filaDe.get(p.id);
    const ultima = idx === res.pago.length - 1;
    const fondoNombre = p.rotacion ? AMARILLO : VERDE;
    poner(r, 2, p.nombre, { fill: fondoNombre, al: { horizontal: "left" }, borde: { left: M, right: M, top: t, bottom: ultima ? M : t } });
    // Horas extra sugeridas de cada semana: como nota en el último día que trabaja esa semana (dentro del mes).
    const notaSemana = new Map<string, string>();
    for (const s of fl?.semanas ?? []) {
      if (s.extra <= 0) continue;
      const dias = Array.from({ length: 7 }, (_, k) => sumar(s.lunes, k)).filter((d) => d.startsWith(res.mes));
      const ultimo = dias.filter((d) => {
        const a = fl?.celdas[d]?.actividad;
        return a && a !== "descanso";
      }).pop();
      if (ultimo) notaSemana.set(ultimo, `Semana del ${Number(s.lunes.slice(8))}: ${fmtNum(s.horas)} h trabajadas − ${fmtNum(s.base)} h = ${fmtNum(s.extra)} h extra sugeridas en la semana`);
    }
    res.fechas.forEach((f, i) => {
      const c = fl?.celdas[f];
      const vals = [c?.c12 ?? null, c?.c55 ?? null, c?.he ? c.he : null];
      for (let s = 0; s < 3; s++) {
        const fill = p.rotacion ? AMARILLO : s === 0 ? VERDE : s === 2 ? NARANJO : undefined;
        const celda = poner(r, col0(i) + s, vals[s], { fill, fmt: FMT_HORAS, borde: { left: t, right: s === 2 ? M : t, top: t, bottom: t } });
        // Las horas extra que sugieren las reglas no se suman: van como nota para decidirlas en la planilla final.
        if (s === 2 && c && c.he == null) {
          const notas = [c.heSugerida > 0 ? `Horas extra sugeridas del día: ${fmtNum(c.heSugerida)} h (${c.detalleHe})` : "", notaSemana.get(f) ?? ""].filter(Boolean);
          if (notas.length) celda.note = notas.join("\n");
        }
      }
    });

    const v = pg.v;
    const man = (k: CampoPagoTurnos) => !!pg.manual[k];
    const ref = (k: number) => `${L(k)}${r}`;
    const f = formula;
    const bm: Borde = { left: M, right: M, top: t, bottom: t };

    poner(r, C(cCO), man("CO") ? v.CO : f(`COUNT(${lista(r, 0)})`, v.CO), { fill: VERDE, fmt: FMT_ENTERO, borde: bm });
    poner(r, C(cCP), man("CP") ? v.CP : f(`COUNT(${lista(r, 1)})`, v.CP), { fmt: FMT_ENTERO, borde: bm });
    const sumaHe = res.fechas.reduce((s, x) => s + (fl?.celdas[x]?.he ?? 0), 0);
    poner(r, C(cCQ), f(`SUM(${lista(r, 2)})`, sumaHe), { fill: NARANJO, fmt: FMT_DECIMAL, borde: bm });
    poner(r, C(cCS), p.nombre, { al: { horizontal: "left" }, borde: { left: M, top: M, bottom: t } });
    poner(r, C(cCT), man("CT") ? v.CT : f(ref(cCQ), v.CT), { fill: NARANJO, fmt: FMT_HORAS, al: { horizontal: "left" }, borde: bm });
    poner(r, C(cCU), man("CU") ? v.CU : f(ref(cCT), v.CU), { fill: NARANJO, fmt: FMT_HORAS, borde: bm });
    const cvFormula = !man("CV") && v.CV === v.CO * reglasMes.bonoCompleto;
    const cwFormula = !man("CW") && v.CW === v.CP * reglasMes.bonoTardeHabil;
    poner(r, C(cCV), cvFormula ? f(`${ref(cCO)}*$${L(cCV)}$3`, v.CV) : v.CV, { fill: VERDE, fmt: FMT_BONO, al: { horizontal: "left" }, borde: bm });
    poner(r, C(cCW), cwFormula ? f(`${ref(cCP)}*$${L(cCW)}$3`, v.CW) : v.CW, { fmt: FMT_BONO, al: { horizontal: "left" }, borde: bm });
    poner(r, C(cCX), f(`${ref(cCV)}+${ref(cCW)}`, v.CX), { fmt: FMT_BONO_TOTAL, borde: { right: M, top: M, bottom: t } });
    poner(r, C(cCY), v.CY, { fmt: "0.00%" });
    poner(r, C(cCZ), f(`${ref(cCX)}*${ref(cCY)}`, v.CZ), { fmt: FMT_PESOS });
    poner(r, C(cDA), f(`${ref(cCX)}+${ref(cCZ)}`, v.DA), { fmt: FMT_PESOS });
    poner(r, C(cDB), man("DB") ? v.DB : f(`${ref(cCO)}+${ref(cCP)}`, v.DB), { fmt: FMT_ENTERO });
    poner(r, C(cDC), man("DC") ? v.DC : f(`${ref(cDB)}*${reglasMes.colacion}`, v.DC), { fmt: FMT_ENTERO });
    poner(r, C(cDD), man("DD") ? v.DD : f(`${ref(cCO)}+${ref(cCP)}`, v.DD), { fmt: FMT_ENTERO });
    const fijo = p.movTurnoFijo ? `+${p.movTurnoFijo}` : "";
    poner(r, C(cDE), man("DE") ? v.DE : f(fijo ? `IF(${ref(cDD)}>0,(${ref(cDD)}*${p.movTurno})${fijo},0)` : `${ref(cDD)}*${p.movTurno}`, v.DE), { fmt: FMT_ENTERO });
    poner(r, C(cDF), v.DF || null, { fmt: FMT_ENTERO });
    poner(r, C(cDG), man("DG") ? v.DG : f(`${ref(cDF)}*${p.movHelada}`, v.DG), { fmt: FMT_ENTERO });
    poner(r, C(cDH), v.DH || null, { fmt: FMT_ENTERO });
    poner(r, C(cDI), man("DI") ? v.DI : f(`${ref(cDH)}*${reglasMes.movDiaNormal}`, v.DI), { fmt: FMT_ENTERO });
    poner(r, C(cDJ), v.DJ || null, { fmt: FMT_PESOS });
    poner(r, C(cDK), v.DK, { fmt: "0.00%" });
    poner(r, C(cDL), f(`${ref(cDJ)}*${ref(cDK)}`, v.DL), { fmt: FMT_PESOS });
    poner(r, C(cDM), f(`${ref(cDJ)}+${ref(cDL)}`, v.DM), { fill: AZUL, fmt: FMT_PESOS });
    poner(r, C(cDN), v.DN || null);
  });
  return wb;
}

export async function exportarTurnos(res: ResultadoTurnos, reglasMes: TurnosReglas) {
  const buf = await construirTurnos(res, reglasMes).xlsx.writeBuffer();
  const url = URL.createObjectURL(new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `turnos_${res.mes}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  avisarDescarga(a.download);
}
