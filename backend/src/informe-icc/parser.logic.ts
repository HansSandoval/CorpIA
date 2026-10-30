/**
 * Interpretación del campo `Evento` del informe ICC — puro.
 * Puerto de `riegos-icc/core/parser_eventos.py`.
 *
 * Trampas del formato, cada una con su contramedida marcada [Tn]:
 *   [T1] decimal con coma ("79,1")
 *   [T2] la unidad `m³/h` es opcional
 *   [T3] `Agua Restante` no es una hora del día: llega a 99:00:00
 *   [T4] `finalizo` sin tilde   [T5] `Irrigacion` sin tilde
 *   [T6] mayúsculas inconsistentes ("6754o" y "6252O")
 *   [T7] paréntesis y `+` dentro del nombre del programa
 */
import type { Catalogo } from "./catalogo";
import type { EventoIcc, FilaInforme, TipoPrograma } from "./modelo";

const PATRON_EVENTO = new RegExp(
  "^Programa de Irrigacion\\s+" +
    "(?<programa>.+?)\\s+" +
    "(?<estado>inicio|finalizo)\\.\\s*" +
    "Agua Restante:\\s*(?<restante>\\d+:\\d{2}:\\d{2})" +
    "(?:\\.\\s*Caudal:\\s*(?<caudal>[\\d.,]+)\\s*(?:m³/h)?\\s*" +
    "Flujo Expectativo\\s*(?<flujo>[\\d.,]+)\\s*(?:m³/h)?)?" +
    "\\s*$",
);

/** El programa quedó detenido esperando al equipo de terreno. No abre ni cierra un riego. */
const PATRON_ESPERA =
  /^Programa de Irrigacion\s+(?<programa>.+?)\s+esta en espera por falla de comunicacion\.\s*Agua Restante:\s*(?<restante>\d+:\d{2}:\d{2})\.?\s*$/;

/**
 * Un programa es un BLOQUE si es un código de bloque, con o sin el sector delante:
 * "625 6252O" (como lo escribía el ICC) o "6252O" (así aparecieron los de la 750
 * desde el 28-sep-2026). Si falta, el sector son los 3 primeros dígitos. [T6]
 */
const PATRON_BLOQUE = /^(?:(?<sector>\d{3})\s+)?(?<bloque>\d{4}[OP])$/i;

/** Un nombre que menciona un código de bloque aunque no calce ningún formato: se avisa en cuarentena. */
const CODIGO_EN_TEXTO = /(?<!\d)\d{4}[OP](?![A-Za-z0-9])/i;

const PARENTESIS_FINAL = /\s*\([^)]*\)\s*$/;

/** Espacios colapsados + mayúsculas. [T6] */
export function normalizar(texto: string | null | undefined): string {
  return (texto ?? "").trim().replace(/\s+/g, " ").toUpperCase();
}

/**
 * Para comparar contra el catálogo: el ICC escribe el mismo programa con y sin
 * tilde ("REIMPULSIÓN EMERGENCIA", "reimpulsion 1"). La clave de emparejamiento
 * (`programaNorm`) NO pasa por acá: conserva el nombre tal como viene.
 */
export function sinTildes(texto: string): string {
  return texto.normalize("NFD").replace(/[̀-ͯ]/g, "");
}

/** "impu+reimpu (INVIERNO)" -> "IMPU+REIMPU": tolera la variante (VERANO). */
export function baseSinParentesis(texto: string | null | undefined): string {
  return normalizar((texto ?? "").replace(PARENTESIS_FINAL, ""));
}

/** "99:00:00" -> 356400 s. Horas SIN tope. [T3] */
export function parsearDuracion(txt: string): number {
  const [h, m, s] = txt.split(":").map((p) => parseInt(p, 10));
  return h * 3600 + m * 60 + s;
}

/** "79,1" -> 79.1 · "0,00" -> 0 · vacío -> null. Con coma y punto a la vez, el punto es de miles. [T1] */
export function parsearNumero(txt: string | null | undefined): number | null {
  if (txt == null) return null;
  let t = txt.trim();
  if (!t) return null;
  if (t.includes(",") && t.includes(".")) t = t.replace(/\./g, "");
  t = t.replace(",", ".");
  if (!/^(\d+\.?\d*|\.\d+)$/.test(t)) return null;
  return Number(t);
}

/** Segundos -> "H:MM:SS", con horas sin tope. */
export function formatearDuracion(seg: number | null | undefined): string {
  if (seg == null) return "";
  const total = Math.abs(Math.round(seg));
  const mm = String(Math.floor((total % 3600) / 60)).padStart(2, "0");
  const ss = String(total % 60).padStart(2, "0");
  return `${seg < 0 ? "-" : ""}${Math.floor(total / 3600)}:${mm}:${ss}`;
}

interface Clasificacion {
  tipo: TipoPrograma;
  bloque: string | null;
  sector: string | null;
  orientacion: string | null;
  nota: string | null;
}

const sinBloque = (tipo: TipoPrograma, nota: string | null = null): Clasificacion => ({
  tipo,
  bloque: null,
  sector: null,
  orientacion: null,
  nota,
});

/** La clasificación va por NOMBRE, nunca por comportamiento. */
export function clasificar(programa: string, catalogo: Catalogo): Clasificacion {
  const norm = sinTildes(normalizar(programa));

  const m = PATRON_BLOQUE.exec(programa.trim());
  if (m?.groups) {
    const bloque = m.groups.bloque.toUpperCase();
    return { tipo: "bloque", bloque, sector: m.groups.sector ?? bloque.slice(0, 3), orientacion: bloque.slice(-1), nota: null };
  }

  // Un nombre que no contiene el código pero está declarado como alias de un bloque.
  const destino = catalogo.aliasBloques.get(norm);
  if (destino) {
    return { tipo: "bloque", bloque: destino.bloque, sector: destino.sector, orientacion: destino.orientacion, nota: null };
  }

  if (catalogo.ornamentales.has(norm)) return sinBloque("ornamental");
  if (catalogo.impulsion.has(norm)) return sinBloque("impulsion");
  if (catalogo.helada?.test(norm)) return sinBloque("helada");

  // Mismo nombre ignorando el paréntesis estacional.
  const base = sinTildes(baseSinParentesis(programa));
  if (catalogo.ornamentalesBase.has(base)) return sinBloque("ornamental", `clasificado por nombre base '${base}'`);
  if (catalogo.impulsionBase.has(base)) return sinBloque("impulsion", `clasificado por nombre base '${base}'`);

  for (const pref of catalogo.prefijosOrnamentales) {
    if (norm.startsWith(pref)) return sinBloque("ornamental", `clasificado por prefijo '${pref}'`);
  }
  for (const pref of catalogo.prefijosImpulsion) {
    if (norm.startsWith(pref)) return sinBloque("impulsion", `clasificado por prefijo '${pref}'`);
  }

  const parecido = CODIGO_EN_TEXTO.exec(programa);
  if (parecido) {
    return sinBloque(
      "no_clasificado",
      `el nombre menciona el bloque ${parecido[0].toUpperCase()} pero no calza ningún formato conocido: agrégalo en aliasBloques del catálogo`,
    );
  }
  return sinBloque("no_clasificado", "programa no está en ningún catálogo");
}

/** Texto crudo -> evento. Nunca lanza: lo que no calza queda `no_clasificado`. */
export function parsearEvento(fila: FilaInforme, catalogo: Catalogo): EventoIcc {
  const texto = fila.evento ?? "";
  const ev: EventoIcc = {
    fila: fila.fila,
    ts: fila.ts,
    texto,
    falla: fila.falla ?? "",
    programa: null,
    programaNorm: null,
    estado: null,
    restanteSeg: null,
    caudalM3h: null,
    flujoEsperadoM3h: null,
    tipo: "no_clasificado",
    bloque: null,
    sector: null,
    orientacion: null,
    motivo: null,
  };

  const limpio = texto.trim();
  const m = PATRON_EVENTO.exec(limpio);
  const espera = m ? null : PATRON_ESPERA.exec(limpio);
  const g = (m ?? espera)?.groups;
  if (!g) {
    ev.motivo = "el texto no calza el formato conocido de evento ICC";
    return ev;
  }

  ev.programa = g.programa.trim();
  ev.programaNorm = normalizar(ev.programa);
  ev.estado = m ? (g.estado as "inicio" | "finalizo") : "espera";
  ev.restanteSeg = parsearDuracion(g.restante);
  ev.caudalM3h = parsearNumero(g.caudal);
  ev.flujoEsperadoM3h = parsearNumero(g.flujo);

  const c = clasificar(ev.programa, catalogo);
  ev.tipo = c.tipo;
  ev.bloque = c.bloque;
  ev.sector = c.sector;
  ev.orientacion = c.orientacion;
  ev.motivo = c.nota;
  return ev;
}

/** Programas clasificados con una regla tolerante, para confirmarlos y agregarlos al catálogo. */
export function notasDeClasificacion(eventos: EventoIcc[]): [string, string][] {
  const vistos = new Map<string, string>();
  for (const e of eventos) {
    if (e.tipo !== "no_clasificado" && e.motivo && e.programaNorm && !vistos.has(e.programaNorm)) {
      vistos.set(e.programaNorm, e.motivo);
    }
  }
  return [...vistos.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
}
