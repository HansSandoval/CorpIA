/**
 * Catálogo de programas del ICC que NO son bloques. Los bloques se reconocen
 * por la forma del nombre ("625 6252O"); el resto, por nombre — nunca por
 * comportamiento: `ornamentales reimpulsion` cicla igual que la impulsión y
 * aun así es riego.
 *
 * Puerto de `riegos-icc/config/programas.json` + `core/catalogo.py`.
 */
import { baseSinParentesis, normalizar, sinTildes } from "./parser.logic";

export interface DefinicionCatalogo {
  impulsion: string[];
  ornamentales: string[];
  /** Red de seguridad para nombres todavía no vistos; lo que entra por acá queda avisado. */
  prefijosImpulsion: string[];
  prefijosOrnamentales: string[];
  /**
   * Programas de control de heladas ("HELADA (S1)", "EMERGENCIA HELADA", "Bloque 3 Helada",
   * "Bloque 1 CH"). Se activan solos: no son riego de un bloque ni entran a la planificación.
   * null = no se reconocen.
   */
  helada: RegExp | null;
  /**
   * Programas que riegan un bloque pero cuyo nombre NO contiene su código
   * ("Bloque 1 RIEGO" -> "Proyecto(B1)"). Los que sí lo traen ("625 6252O" o "6252O") se
   * reconocen solos y no se agregan acá. Un nombre nuevo se resuelve con una línea,
   * sin tocar el parser. Un texto es el código del bloque; si ese bloque no es de huerto
   * (sector Clonal), se da también su sector: `{ bloque, sector }`.
   */
  aliasBloques?: Record<string, AliasBloqueDef>;
}

export type AliasBloqueDef = string | { bloque: string; sector?: string | null; orientacion?: string | null };

/** A qué bloque apunta un alias, ya normalizado. */
export interface AliasBloque {
  bloque: string;
  sector: string | null;
  orientacion: string | null;
}

export interface Catalogo {
  impulsion: Set<string>;
  impulsionBase: Set<string>;
  ornamentales: Set<string>;
  ornamentalesBase: Set<string>;
  prefijosImpulsion: string[];
  prefijosOrnamentales: string[];
  helada: RegExp | null;
  /** Nombre normalizado (sin tildes, mayúsculas) -> bloque al que riega. */
  aliasBloques: Map<string, AliasBloque>;
}

export const CATALOGO_LA_REDONDA: DefinicionCatalogo = {
  impulsion: [
    "pozo",
    "impu+reimpu (INVIERNO)",
    "reimpulsion 1",
    "reimpulsion 2",
    "IMPULSION LOS AGUSTINOS MOTOR 30HP MAS REIMPULSION 100HP",
  ],
  ornamentales: ["ornamentales reimpulsion", "ornamentales oficina"],
  prefijosImpulsion: ["reimpulsion", "impulsion", "pozo"],
  prefijosOrnamentales: ["ornamentales"],
  // "CH" = control de heladas, como lo llama la planilla del fundo ("Bloque 1 CH").
  helada: /\b(?:HELADA|CH)\b/,
  // Los 4 bloques del sector Clonal: el ICC los llama "Bloque N RIEGO" (y "Bloque N Helada" en heladas).
  aliasBloques: {
    "Bloque 1 RIEGO": { bloque: "Proyecto(B1)", sector: "Clonal" },
    "Bloque 2 RIEGO": { bloque: "Proyecto(B2)", sector: "Clonal" },
    "Bloque 3 RIEGO": { bloque: "Proyecto(B3)", sector: "Clonal" },
    "Bloque 4 RIEGO": { bloque: "Proyecto(B4)", sector: "Clonal" },
  },
};

const norm = (t: string) => sinTildes(normalizar(t));
const base = (t: string) => sinTildes(baseSinParentesis(t));

/** Código de huerto: 4 dígitos + orientación (6001P, 7502O). De él salen el sector y la orientación. */
const CODIGO_HUERTO = /^\d{4}[OP]$/i;

function aliasNormalizado(nombre: string, def: AliasBloqueDef): AliasBloque {
  const bloque = (typeof def === "string" ? def : def.bloque).trim();
  if (!bloque) throw new Error(`aliasBloques['${nombre}']: falta el código del bloque.`);
  if (CODIGO_HUERTO.test(bloque)) {
    const cod = bloque.toUpperCase();
    return { bloque: cod, sector: cod.slice(0, 3), orientacion: cod.slice(-1) };
  }
  // Un código que no es de huerto ("Proyecto(B1)") se respeta tal cual: es el de la base de datos.
  const o = typeof def === "string" ? null : def;
  return { bloque, sector: o?.sector ?? null, orientacion: o?.orientacion ?? null };
}

export function prepararCatalogo(def: DefinicionCatalogo = CATALOGO_LA_REDONDA): Catalogo {
  const aliasBloques = new Map<string, AliasBloque>();
  for (const [nombre, destino] of Object.entries(def.aliasBloques ?? {})) {
    aliasBloques.set(norm(nombre), aliasNormalizado(nombre, destino));
  }
  return {
    aliasBloques,
    impulsion: new Set(def.impulsion.map(norm)),
    impulsionBase: new Set(def.impulsion.map(base)),
    ornamentales: new Set(def.ornamentales.map(norm)),
    ornamentalesBase: new Set(def.ornamentales.map(base)),
    prefijosImpulsion: def.prefijosImpulsion.map(norm),
    prefijosOrnamentales: def.prefijosOrnamentales.map(norm),
    helada: def.helada,
  };
}
