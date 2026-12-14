/**
 * Lectura del libro de fertilización («Programa fertilizacion 2026-2027.xlsx») — puro.
 *
 * - BD: cuenta contable, ha y mm/riego de cada bloque (los clonales vienen como «Bloque N»).
 * - PROGRAMA: dosis por hectárea por mes, una tabla para el adulto y otra para el clonal.
 * - Hojas de producto (Amonio, Potasio, …): cada riego registrado con su real, fecha y aplicador.
 *   Cada mes es una banda de columnas que parte en el título «PRODUCTO MES 2026»; dentro, cada
 *   fila de encabezados «RIEGO REAL FECHA RESPONSABLE» abre una sección (primera, segunda
 *   aplicación…). Solo se toman los riegos con real anotado.
 *
 * No se toca nada que el libro no traiga: lo que viene mal escrito (fechas imposibles, cantidades
 * en texto) se conserva tal cual en `textoLibro` para que la app lo muestre en «no calza».
 */
import * as XLSX from "xlsx";

export type ClaveProducto = "sulfato" | "potasio" | "calcio" | "amonio" | "dmpp" | "fosforico" | "magnesio";

export interface ProductoBase {
  clave: ClaveProducto;
  nombre: string;
  unidad: "kg" | "L";
  unidadPrograma: "kg/ha" | "L/ha" | "cc/ha";
  densidad: number | null;
  sacoKg: number | null;
  paso: number;
  topeKgHaMm: number | null;
  riegos: number;
  estanqueAparte: boolean;
}

/** Productos del libro con las reglas de las notas al pie de PROGRAMA. Editables después en la app. */
export const PRODUCTOS_BASE: ProductoBase[] = [
  { clave: "sulfato", nombre: "Sulfato de amonio", unidad: "kg", unidadPrograma: "kg/ha", densidad: null, sacoKg: 25, paso: 1, topeKgHaMm: null, riegos: 4, estanqueAparte: false },
  { clave: "potasio", nombre: "Nitrato de potasio", unidad: "kg", unidadPrograma: "kg/ha", densidad: null, sacoKg: 25, paso: 1, topeKgHaMm: 2, riegos: 1, estanqueAparte: false },
  { clave: "calcio", nombre: "Nitrato de calcio", unidad: "kg", unidadPrograma: "kg/ha", densidad: null, sacoKg: 25, paso: 1, topeKgHaMm: null, riegos: 2, estanqueAparte: true },
  { clave: "amonio", nombre: "Nitrato de amonio", unidad: "L", unidadPrograma: "kg/ha", densidad: 1.2, sacoKg: null, paso: 1, topeKgHaMm: null, riegos: 2, estanqueAparte: false },
  { clave: "dmpp", nombre: "Novatec", unidad: "L", unidadPrograma: "cc/ha", densidad: null, sacoKg: null, paso: 0.1, topeKgHaMm: null, riegos: 1, estanqueAparte: false },
  { clave: "fosforico", nombre: "Ácido fosfórico", unidad: "L", unidadPrograma: "kg/ha", densidad: 1.6, sacoKg: null, paso: 0.1, topeKgHaMm: null, riegos: 2, estanqueAparte: false },
  { clave: "magnesio", nombre: "Nitrato de magnesio", unidad: "kg", unidadPrograma: "kg/ha", densidad: null, sacoKg: 25, paso: 1, topeKgHaMm: null, riegos: 1, estanqueAparte: false },
];

/** Hoja del libro → producto. */
const HOJAS: Record<string, ClaveProducto> = {
  amonio: "amonio",
  potasio: "potasio",
  "sulfato de amonio": "sulfato",
  novatec: "dmpp",
  calcio: "calcio",
  magnesio: "magnesio",
  fosforico: "fosforico",
};

/** Columnas de cada tabla de PROGRAMA, en orden (desde la columna C). */
const COLUMNAS_PROGRAMA: Record<"adulto" | "clonal", ClaveProducto[]> = {
  adulto: ["sulfato", "potasio", "calcio", "amonio", "dmpp"],
  clonal: ["sulfato", "fosforico", "potasio", "magnesio", "dmpp"],
};

const MESES: Record<string, number> = { ENERO: 1, FEBRERO: 2, MARZO: 3, ABRIL: 4, MAYO: 5, JUNIO: 6, JULIO: 7, AGOSTO: 8, SEPTIEMBRE: 9, OCTUBRE: 10, NOVIEMBRE: 11, DICIEMBRE: 12 };
const MESES_TEMPORADA = ["SEPTIEMBRE", "OCTUBRE", "NOVIEMBRE", "DICIEMBRE", "ENERO", "FEBRERO", "MARZO", "ABRIL"];

export interface BloqueLibro {
  cuenta: number;
  ha: number | null;
  mm: number | null;
}

export interface AplicacionLibro {
  bloque: string;
  producto: ClaveProducto;
  /** YYYY-MM del mes del programa al que pertenece. */
  mes: string;
  /** YYYY-MM-DD; null si la celda no era una fecha. */
  fecha: string | null;
  real: number;
  aplicador: string | null;
  /** Lo escrito cuando la cantidad o la fecha no se pudieron leer como tales. */
  textoLibro: string | null;
}

export interface LibroFertilizacion {
  /** Año en que parte la temporada (septiembre). */
  anioInicio: number;
  bd: Record<string, BloqueLibro>;
  programa: Record<"adulto" | "clonal", Record<string, Partial<Record<ClaveProducto, number>>>>;
  /** Cuenta de las hojas de producto cuando no es la de BD. */
  cuentasHoja: Record<string, number>;
  aplicaciones: AplicacionLibro[];
}

/** Meses que abarca la temporada del libro: de septiembre a agosto. `hasta` queda fuera. */
export function rangoTemporada(anioInicio: number): { desde: string; hasta: string } {
  return { desde: `${anioInicio}-09-01`, hasta: `${anioInicio + 1}-09-01` };
}

export class ErrorLibro extends Error {}

const valor = (ws: XLSX.WorkSheet, r: number, c: number): unknown => ws[XLSX.utils.encode_cell({ r, c })]?.v;
const texto = (v: unknown) => (v == null ? "" : String(v).trim());
const esBloque = (v: unknown) => typeof v === "string" && /^(\d{4}[OP]|BLOQUE\s*\d)$/i.test(v.trim());
/** Códigos de la app: 6001P (mayúscula) y los clonales «Bloque N» → Proyecto(BN). */
export const codigoBloque = (v: string) =>
  v.trim().toUpperCase().replace(/^BLOQUE\s*(\d)$/, (_m, n: string) => `Proyecto(B${n})`);
const serialAIso = (n: number) => new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 86_400_000).toISOString().slice(0, 10);
const aplicadorLimpio = (v: string) => (/^[a-záéíóúñ]+$/i.test(v) ? v[0].toUpperCase() + v.slice(1).toLowerCase() : null);

function hoja(libro: XLSX.WorkBook, nombre: string): XLSX.WorkSheet | null {
  const real = libro.SheetNames.find((n) => n.trim().toLowerCase() === nombre);
  return real ? libro.Sheets[real] : null;
}

function leerBd(ws: XLSX.WorkSheet): Record<string, BloqueLibro> {
  const out: Record<string, BloqueLibro> = {};
  const rango = XLSX.utils.decode_range(ws["!ref"] ?? "A1");
  for (let r = 1; r <= rango.e.r; r++) {
    const b = valor(ws, r, 1);
    const cuenta = valor(ws, r, 0);
    if (!esBloque(b) || typeof cuenta !== "number") continue;
    const mm = valor(ws, r, 2);
    const ha = valor(ws, r, 3);
    out[codigoBloque(b as string)] = {
      cuenta,
      mm: typeof mm === "number" ? Math.round(mm * 1000) / 1000 : null,
      ha: typeof ha === "number" ? ha : null,
    };
  }
  return out;
}

/** Busca las tablas de PROGRAMA por su fila de encabezados «Mes | SULFATO DE AMONIO | …». */
function leerPrograma(ws: XLSX.WorkSheet, anioInicio: number): LibroFertilizacion["programa"] {
  const programa: LibroFertilizacion["programa"] = { adulto: {}, clonal: {} };
  const rango = XLSX.utils.decode_range(ws["!ref"] ?? "A1");
  const cabeceras: number[] = [];
  for (let r = 0; r <= rango.e.r; r++) {
    if (texto(valor(ws, r, 1)).toLowerCase() === "mes" && /sulfato/i.test(texto(valor(ws, r, 2)))) cabeceras.push(r);
  }
  cabeceras.forEach((rc) => {
    // El adulto tiene nitrato de amonio en sus columnas; el clonal, ácido fosfórico.
    const nombres = [2, 3, 4, 5, 6].map((c) => texto(valor(ws, rc, c)).toUpperCase()).join("|");
    const sector: "adulto" | "clonal" = /FOSF/.test(nombres) ? "clonal" : "adulto";
    for (let r = rc + 1; r <= Math.min(rc + 14, rango.e.r); r++) {
      const mesTxt = texto(valor(ws, r, 1)).toUpperCase();
      if (mesTxt === "TOTAL") break;
      const num = MESES[mesTxt];
      if (!num || !MESES_TEMPORADA.includes(mesTxt)) continue;
      const mes = `${num >= 9 ? anioInicio : anioInicio + 1}-${String(num).padStart(2, "0")}`;
      COLUMNAS_PROGRAMA[sector].forEach((prod, i) => {
        const v = valor(ws, r, 2 + i);
        if (typeof v === "number" && v > 0) (programa[sector][mes] ??= {})[prod] = v;
      });
    }
  });
  return programa;
}

/** Año de la temporada: el de los títulos «… SEPTIEMBRE 2026» de las hojas de producto. */
function anioDeTemporada(libro: XLSX.WorkBook): number | null {
  for (const nombre of libro.SheetNames) {
    const ws = libro.Sheets[nombre];
    const rango = XLSX.utils.decode_range(ws["!ref"] ?? "A1");
    for (let c = 0; c <= Math.min(rango.e.c, 80); c++) {
      const m = texto(valor(ws, 1, c)).toUpperCase().match(/SEPTIEMBRE\s+(\d{4})/);
      if (m) return Number(m[1]);
    }
  }
  return null;
}

function leerHojaProducto(ws: XLSX.WorkSheet, producto: ClaveProducto, anioInicio: number, cuentasHoja: Map<string, Set<number>>): AplicacionLibro[] {
  const out: AplicacionLibro[] = [];
  const rango = XLSX.utils.decode_range(ws["!ref"] ?? "A1");
  const bandas: { c: number; mes: string }[] = [];
  for (let c = 0; c <= rango.e.c; c++) {
    const m = texto(valor(ws, 1, c)).toUpperCase().match(/(SEPTIEMBRE|OCTUBRE|NOVIEMBRE|DICIEMBRE|ENERO|FEBRERO|MARZO|ABRIL)/);
    if (!m) continue;
    const num = MESES[m[1]];
    bandas.push({ c, mes: `${num >= 9 ? anioInicio : anioInicio + 1}-${String(num).padStart(2, "0")}` });
  }
  const esRiego = (r: number, c: number) => /^RIEGO\s*$/i.test(texto(valor(ws, r, c)));
  bandas.forEach((banda, i) => {
    const cFin = i + 1 < bandas.length ? bandas[i + 1].c - 3 : rango.e.c;
    const cBloque = banda.c - 1;
    const cCuenta = banda.c - 2;
    const filasCab: number[] = [];
    for (let r = 0; r <= rango.e.r; r++) {
      for (let c = banda.c; c <= cFin; c++) {
        if (esRiego(r, c)) {
          filasCab.push(r);
          break;
        }
      }
    }
    filasCab.forEach((rc, k) => {
      const hasta = k + 1 < filasCab.length ? filasCab[k + 1] - 1 : rango.e.r;
      const grupos: number[] = [];
      for (let c = banda.c; c <= cFin; c++) if (esRiego(rc, c)) grupos.push(c);
      for (let r = rc + 1; r <= hasta; r++) {
        const b = valor(ws, r, cBloque);
        if (!esBloque(b)) continue;
        const bloque = codigoBloque(b as string);
        const cuenta = valor(ws, r, cCuenta);
        if (typeof cuenta === "number") {
          const s = cuentasHoja.get(bloque) ?? new Set<number>();
          s.add(cuenta);
          cuentasHoja.set(bloque, s);
        }
        for (const g of grupos) {
          const real = valor(ws, r, g + 1);
          if (real == null || real === "") continue;
          const num = typeof real === "number" ? real : Number(texto(real).replace(",", ".").match(/[\d.]+/)?.[0]);
          if (!Number.isFinite(num)) continue;
          const fecha = valor(ws, r, g + 2);
          const quien = texto(valor(ws, r, g + 3));
          const notas = [typeof real === "number" ? "" : texto(real), fecha != null && typeof fecha !== "number" ? texto(fecha) : "", quien && !aplicadorLimpio(quien) ? quien : ""].filter(Boolean);
          out.push({
            bloque,
            producto,
            mes: banda.mes,
            fecha: typeof fecha === "number" ? serialAIso(fecha) : null,
            real: Math.round(num * 1000) / 1000,
            aplicador: quien ? aplicadorLimpio(quien) : null,
            textoLibro: notas.length ? notas.join(" · ") : null,
          });
        }
      }
    });
  });
  return out;
}

/** Lee el libro completo. Lanza `ErrorLibro` si no tiene la forma del libro de fertilización. */
export function leerLibroFertilizacion(libro: XLSX.WorkBook): LibroFertilizacion {
  const bdHoja = hoja(libro, "bd");
  const progHoja = hoja(libro, "programa");
  if (!bdHoja || !progHoja) {
    throw new ErrorLibro("El archivo no es el libro de fertilización: le faltan las hojas BD y PROGRAMA.");
  }
  const anioInicio = anioDeTemporada(libro);
  if (anioInicio == null) {
    throw new ErrorLibro("No se encontró la temporada: las hojas de producto deben tener títulos como «AMONIO SEPTIEMBRE 2026».");
  }
  const bd = leerBd(bdHoja);
  if (Object.keys(bd).length === 0) throw new ErrorLibro("La hoja BD no trae bloques con su cuenta.");
  const programa = leerPrograma(progHoja, anioInicio);

  const cuentasPorHoja = new Map<string, Set<number>>();
  const aplicaciones: AplicacionLibro[] = [];
  for (const nombre of libro.SheetNames) {
    const producto = HOJAS[nombre.trim().toLowerCase()];
    if (producto) aplicaciones.push(...leerHojaProducto(libro.Sheets[nombre], producto, anioInicio, cuentasPorHoja));
  }
  unirAplicadoresParecidos(aplicaciones);
  const cuentasHoja: Record<string, number> = {};
  for (const [bloque, cuentas] of cuentasPorHoja) {
    const otra = [...cuentas].find((c) => c !== bd[bloque]?.cuenta);
    if (otra != null && bd[bloque]) cuentasHoja[bloque] = otra;
  }
  return { anioInicio, bd, programa, cuentasHoja, aplicaciones };
}

/** Distancia de edición entre dos palabras (letras cambiadas, agregadas o quitadas). */
function distancia(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return d[a.length][b.length];
}

/**
 * Un aplicador escrito con una letra de diferencia de otro más frecuente es el mismo
 * (en el libro: «Maecelino» = «Marcelino»). Se corrige al de más registros.
 */
export function unirAplicadoresParecidos(aplicaciones: { aplicador: string | null }[]): void {
  const cuenta = new Map<string, number>();
  for (const a of aplicaciones) if (a.aplicador) cuenta.set(a.aplicador, (cuenta.get(a.aplicador) ?? 0) + 1);
  const nombres = [...cuenta.keys()];
  const destino = new Map<string, string>();
  for (const n of nombres) {
    const mejor = nombres
      .filter((o) => o !== n && (cuenta.get(o) ?? 0) > (cuenta.get(n) ?? 0) && distancia(o.toLowerCase(), n.toLowerCase()) <= 1)
      .sort((x, y) => (cuenta.get(y) ?? 0) - (cuenta.get(x) ?? 0))[0];
    if (mejor) destino.set(n, mejor);
  }
  for (const a of aplicaciones) if (a.aplicador && destino.has(a.aplicador)) a.aplicador = destino.get(a.aplicador)!;
}
