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
  /** Programas de control de heladas ("HELADA (S1)", "EMERGENCIA HELADA", "Bloque 3 Helada"). null = no se reconocen. */
  helada: RegExp | null;
}

export interface Catalogo {
  impulsion: Set<string>;
  impulsionBase: Set<string>;
  ornamentales: Set<string>;
  ornamentalesBase: Set<string>;
  prefijosImpulsion: string[];
  prefijosOrnamentales: string[];
  helada: RegExp | null;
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
  helada: /\bHELADA\b/,
};

const norm = (t: string) => sinTildes(normalizar(t));
const base = (t: string) => sinTildes(baseSinParentesis(t));

export function prepararCatalogo(def: DefinicionCatalogo = CATALOGO_LA_REDONDA): Catalogo {
  return {
    impulsion: new Set(def.impulsion.map(norm)),
    impulsionBase: new Set(def.impulsion.map(base)),
    ornamentales: new Set(def.ornamentales.map(norm)),
    ornamentalesBase: new Set(def.ornamentales.map(base)),
    prefijosImpulsion: def.prefijosImpulsion.map(norm),
    prefijosOrnamentales: def.prefijosOrnamentales.map(norm),
    helada: def.helada,
  };
}
