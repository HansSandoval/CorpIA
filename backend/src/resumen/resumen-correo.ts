/**
 * Correo del resumen ejecutivo — puro. Dibuja cualquier sección a partir del
 * modelo genérico (KPIs, alertas, primera serie, tablas), así una sección
 * nueva (fertilización…) sale en el correo sin tocar este archivo.
 *
 * HTML "de correo": tablas y estilos en línea (Gmail/Outlook ignoran <style>
 * y no muestran SVG). El logo va como imagen adjunta con `cid:`.
 */
import type { ResumenEjecutivo, SeccionResumen, SerieReporte, TonoReporte } from "../contracts";
import { fechaCorta, num } from "./formato";

export const CID_LOGO = "logo-corpora";

const C = {
  navy: "#22397A",
  ink: "#15213F",
  muted: "#66728A",
  line: "#D6DDE8",
  soft: "#EEF1F6",
  ok: "#2E7A47",
  atencion: "#A06A22",
  critico: "#BB3E1E",
  neutro: "#3B4763",
};
const FONDO_TONO: Record<TonoReporte, string> = { ok: "#E0EFE5", atencion: "#F3E8D6", critico: "#F6E1D9", neutro: "#EEF1F6" };
const SEMAFORO_TEXTO = { ok: "En regla", atencion: "Atención", critico: "Crítico", sin_datos: "Sin datos" } as const;

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

const colorTono = (t: TonoReporte | undefined) => C[t ?? "neutro"];

function kpisHtml(s: SeccionResumen): string {
  const celdas = s.kpis.map(
    (k) => `<td valign="top" width="33%" style="padding:6px">
      <div style="border:1px solid ${C.line};border-top:3px solid ${colorTono(k.tono)};border-radius:6px;padding:10px 12px;background:#fff">
        <div style="font-size:10px;letter-spacing:.5px;text-transform:uppercase;color:${C.muted}">${esc(k.etiqueta)}</div>
        <div style="font-size:22px;font-weight:bold;color:${colorTono(k.tono === "neutro" ? undefined : k.tono)};margin-top:4px">${esc(k.valor)}${
          k.unidad ? ` <span style="font-size:12px;font-weight:normal;color:${C.muted}">${esc(k.unidad)}</span>` : ""
        }</div>
        ${k.detalle ? `<div style="font-size:11px;color:${C.muted};margin-top:2px">${esc(k.detalle)}</div>` : ""}
      </div></td>`,
  );
  const filas: string[] = [];
  for (let i = 0; i < celdas.length; i += 3) filas.push(`<tr>${celdas.slice(i, i + 3).join("")}</tr>`);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${filas.join("")}</table>`;
}

/** Barras verticales hechas con celdas (se ven en todos los clientes de correo). */
function serieHtml(serie: SerieReporte): string {
  const valores = serie.valores.map((v) => v ?? 0);
  const comparar = serie.comparar?.valores.map((v) => v ?? 0) ?? [];
  const max = Math.max(1, serie.meta ?? 0, ...valores, ...comparar);
  const ALTO = 90;
  const barra = (v: number | null, color: string) =>
    v == null
      ? `<div style="height:2px;background:${C.line}"></div>`
      : `<div style="height:${Math.max(2, Math.round((v / max) * ALTO))}px;background:${color};border-radius:2px 2px 0 0"></div>`;
  const cols = serie.etiquetas.map((et, i) => {
    const v = serie.valores[i];
    const color =
      serie.meta != null && v != null ? (v >= serie.meta ? C.ok : v >= serie.meta * 0.83 ? C.atencion : C.critico) : C.navy;
    const par = serie.comparar
      ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
           <td valign="bottom" width="50%" style="padding:0 1px">${barra(serie.comparar.valores[i], "#B9C4D8")}</td>
           <td valign="bottom" width="50%" style="padding:0 1px">${barra(v, color)}</td></tr></table>`
      : barra(v, color);
    return `<td valign="bottom" align="center" style="padding:0 3px;height:${ALTO + 16}px">
      <div style="font-size:9px;color:${C.muted};margin-bottom:2px">${v == null ? "—" : num(v, serie.unidad === "%" ? 0 : 0)}</div>${par}
      <div style="font-size:9px;color:${C.muted};margin-top:3px;border-top:1px solid ${C.line};padding-top:2px">${esc(et)}</div></td>`;
  });
  const leyenda = serie.comparar
    ? `<span style="display:inline-block;width:8px;height:8px;background:#B9C4D8"></span> ${esc(serie.comparar.nombre)} &nbsp;
       <span style="display:inline-block;width:8px;height:8px;background:${C.navy}"></span> ${esc(serie.nombre ?? "Valor")}`
    : serie.meta != null
      ? `Meta ${num(serie.meta)}${esc(serie.unidad)}`
      : "";
  return `<div style="margin-top:14px">
    <div style="font-size:12px;font-weight:bold;color:${C.ink}">${esc(serie.titulo)} <span style="font-weight:normal;color:${C.muted}">(${esc(serie.unidad)})</span></div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:6px"><tr>${cols.join("")}</tr></table>
    <div style="font-size:10px;color:${C.muted};margin-top:4px">${leyenda}</div></div>`;
}

function tablaHtml(t: SeccionResumen["tablas"][number]): string {
  const th = t.columnas
    .map(
      (c) =>
        `<th align="${c.alinear === "izq" ? "left" : "right"}" style="font-size:10px;font-weight:normal;text-transform:uppercase;letter-spacing:.4px;color:${C.muted};padding:6px 8px;border-bottom:1px solid ${C.line}">${esc(c.titulo)}</th>`,
    )
    .join("");
  const filas = t.filas
    .map(
      (f) =>
        `<tr>${f.celdas
          .map(
            (v, i) =>
              `<td align="${t.columnas[i]?.alinear === "izq" ? "left" : "right"}" style="font-size:12px;color:${C.ink};padding:6px 8px;border-bottom:1px solid ${C.soft}${
                i === 0 && f.tono && f.tono !== "neutro" ? `;border-left:3px solid ${colorTono(f.tono)}` : ""
              }">${esc(v)}</td>`,
          )
          .join("")}</tr>`,
    )
    .join("");
  return `<div style="margin-top:16px"><div style="font-size:12px;font-weight:bold;color:${C.ink};margin-bottom:4px">${esc(t.titulo)}</div>
    <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr>${th}</tr>${filas}</table></div>`;
}

function seccionHtml(s: SeccionResumen): string {
  const tono = s.semaforo === "sin_datos" ? "neutro" : s.semaforo;
  const alertas = s.alertas.length
    ? `<div style="margin-top:12px;background:${FONDO_TONO.atencion};border-radius:6px;padding:8px 12px">${s.alertas
        .map((a) => `<div style="font-size:12px;color:${C.ink};padding:2px 0">• ${esc(a)}</div>`)
        .join("")}</div>`
    : "";
  return `<div style="background:#fff;border:1px solid ${C.line};border-radius:8px;padding:18px 18px 20px;margin-top:16px">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
      <td><div style="font-size:17px;font-weight:bold;color:${C.navy}">${esc(s.titulo)}</div></td>
      <td align="right"><span style="font-size:11px;font-weight:bold;color:${colorTono(tono)};background:${FONDO_TONO[tono]};border-radius:10px;padding:3px 10px">${SEMAFORO_TEXTO[s.semaforo]}</span></td>
    </tr></table>
    <div style="font-size:13px;color:${C.neutro};margin:6px 0 10px">${esc(s.titular)}</div>
    ${kpisHtml(s)}${alertas}${s.series[0] ? serieHtml(s.series[0]) : ""}${s.tablas.map(tablaHtml).join("")}
  </div>`;
}

export interface CorreoResumen {
  asunto: string;
  texto: string;
  html: string;
}

export function correoResumen(r: ResumenEjecutivo, appUrl: string): CorreoResumen {
  const periodo = `Semana ${r.periodo.numero} · ${fechaCorta(r.periodo.desde)} al ${fechaCorta(r.periodo.hasta)}`;
  const asunto = `Resumen de riego — ${r.campo.nombre} — ${periodo}`;
  const avisoSim = r.simulado
    ? `<div style="margin-top:12px;font-size:11px;color:${C.atencion};background:${FONDO_TONO.atencion};border-radius:6px;padding:6px 10px">Incluye riego simulado: aún no hay datos reales del controlador para parte del período.</div>`
    : "";
  const html = `<div style="background:${C.soft};padding:24px 12px;font-family:Arial,Helvetica,sans-serif">
  <div style="max-width:680px;margin:0 auto">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.navy};border-radius:8px 8px 0 0"><tr>
      <td style="padding:14px 18px"><img src="cid:${CID_LOGO}" alt="Córpora Agrícola" width="150" style="display:block;background:#fff;border-radius:6px;padding:6px 8px"></td>
      <td align="right" style="padding:14px 18px;color:#fff">
        <div style="font-size:11px;letter-spacing:.6px;opacity:.75">RESUMEN EJECUTIVO</div>
        <div style="font-size:18px;font-weight:bold">${esc(r.campo.nombre)}</div>
        <div style="font-size:12px;opacity:.85">${esc(periodo)}</div></td>
    </tr></table>
    <div style="height:4px;background:${C.ok}"></div>
    ${avisoSim}
    ${r.secciones.map(seccionHtml).join("")}
    <div style="text-align:center;margin-top:20px">
      <a href="${esc(appUrl)}/" style="display:inline-block;background:${C.navy};color:#fff;padding:10px 20px;border-radius:6px;text-decoration:none;font-size:13px;font-weight:bold">Abrir CorpIA</a>
    </div>
    <div style="text-align:center;font-size:10px;color:${C.muted};margin-top:14px">Evaluado hasta el ${fechaCorta(r.periodo.evaluadoHasta)} · Generado por CorpIA · Córpora Agrícola</div>
  </div></div>`;

  const texto = [
    asunto,
    r.simulado ? "(Incluye riego simulado: aún no hay datos reales del controlador para parte del período.)" : "",
    "",
    ...r.secciones.flatMap((s) => [
      `== ${s.titulo} (${SEMAFORO_TEXTO[s.semaforo]}) ==`,
      s.titular,
      ...s.kpis.map((k) => `- ${k.etiqueta}: ${k.valor}${k.unidad ? ` ${k.unidad}` : ""}${k.detalle ? ` (${k.detalle})` : ""}`),
      ...s.alertas.map((a) => `! ${a}`),
      "",
    ]),
    `Abrir CorpIA: ${appUrl}/`,
  ]
    .filter((l, i, arr) => !(l === "" && arr[i - 1] === ""))
    .join("\n");

  return { asunto, texto, html };
}
