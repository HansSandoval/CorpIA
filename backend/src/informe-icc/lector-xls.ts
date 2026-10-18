/**
 * Lectura del `.xls` que entrega el ICC: una hoja con `Tiempo Log`, `Evento`
 * y `Falla`. Puerto de `riegos-icc/core/lector_icc.py`.
 *
 * A diferencia de la app de escritorio, acá el archivo lo sube alguien por la
 * web: si no trae esas columnas se rechaza con un mensaje claro, en vez de
 * leerlo por posición y guardar basura.
 */
import { createHash } from "node:crypto";
import * as XLSX from "xlsx";
import type { FilaInforme } from "./modelo";

/** Firma OLE2: el `.xls` real del ICC (Excel 97-2003). */
const MAGIC_OLE2 = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);
/** Firma ZIP: un `.xlsx` (si alguien lo guardó de nuevo desde Excel; las columnas igual se validan). */
const MAGIC_ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04]);

/** Hojas de la planilla que genera la app de escritorio a partir del informe: no es el informe. */
const HOJAS_APP_ESCRITORIO = ["Riego diario", "Ciclos"];

const COL_TIEMPO = "tiempo log";
const COL_EVENTO = "evento";
const COL_FALLA = "falla";

/** Un informe real del ICC trae hasta 10.000 filas (su tope de exportación): más que esto no es un informe. */
export const MAX_FILAS = 50_000;
/** Largo máximo del texto de un evento; los reales miden ~130 caracteres. */
export const MAX_LARGO_EVENTO = 1_000;
/** Tope de lo que puede ocupar un .xlsx una vez descomprimido (defensa contra «bombas» zip). */
export const MAX_DESCOMPRIMIDO = 64 * 1024 * 1024;
const MAX_ENTRADAS_ZIP = 300;

/** El archivo no es un informe del ICC legible. El mensaje se le muestra a quien lo subió. */
export class ErrorDeLectura extends Error {}

export interface InformeLeido {
  sha256: string;
  hoja: string;
  columnas: string[];
  filas: FilaInforme[];
  filasVacias: number;
}

const dos = (n: number) => String(n).padStart(2, "0");

/** Milisegundos desde la época -> `YYYY-MM-DDTHH:MM:SS` (hora de reloj, sin zona). */
function aTextoReloj(ms: number): string {
  const d = new Date(ms);
  return (
    `${d.getUTCFullYear()}-${dos(d.getUTCMonth() + 1)}-${dos(d.getUTCDate())}` +
    `T${dos(d.getUTCHours())}:${dos(d.getUTCMinutes())}:${dos(d.getUTCSeconds())}`
  );
}

/**
 * Serial de Excel -> hora de reloj, redondeada al segundo (sin eso salen
 * duraciones tipo 1:37:09.999983 y las comparaciones fallan). Respeta el modo
 * 1904 del libro en vez de asumir la época 1899-12-30.
 */
function serialATexto(serial: number, fecha1904: boolean): string | null {
  if (!Number.isFinite(serial) || serial <= 0) return null;
  const epoca = fecha1904 ? Date.UTC(1904, 0, 1) : Date.UTC(1899, 11, 30);
  return aTextoReloj(epoca + Math.round(serial * 86_400) * 1000);
}

const PATRONES_TEXTO: RegExp[] = [
  /^(?<d>\d{1,2})[-/](?<m>\d{1,2})[-/](?<y>\d{4})\s+(?<h>\d{1,2}):(?<mi>\d{2}):(?<s>\d{2})$/,
  /^(?<y>\d{4})-(?<m>\d{1,2})-(?<d>\d{1,2})[ T](?<h>\d{1,2}):(?<mi>\d{2}):(?<s>\d{2})$/,
];

function textoAReloj(texto: string): string | null {
  for (const p of PATRONES_TEXTO) {
    const g = p.exec(texto)?.groups;
    if (!g) continue;
    const [y, m, d, h, mi, s] = [g.y, g.m, g.d, g.h, g.mi, g.s].map(Number);
    const ms = Date.UTC(y, m - 1, d, h, mi, s);
    const dt = new Date(ms);
    if (dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d || h > 23 || mi > 59 || s > 59) return null;
    return aTextoReloj(ms);
  }
  return null;
}

function aReloj(valor: unknown, fecha1904: boolean): string | null {
  if (valor == null || valor === "") return null;
  if (typeof valor === "number") return serialATexto(valor, fecha1904);
  const texto = String(valor).trim();
  return texto ? textoAReloj(texto) : null;
}

/**
 * Suma lo que declaran los archivos internos de un ZIP, SIN descomprimir nada.
 * null si no se puede leer el directorio central (el archivo se rechaza).
 */
export function tamanoDescomprimidoZip(zip: Buffer): { entradas: number; bytes: number } | null {
  // Registro de fin de directorio central: firma 0x06054b50, a lo más 64 KB desde el final.
  const desde = Math.max(0, zip.length - 22 - 65_535);
  let eocd = -1;
  for (let i = zip.length - 22; i >= desde; i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) return null;
  const entradas = zip.readUInt16LE(eocd + 10);
  let pos = zip.readUInt32LE(eocd + 16);
  let bytes = 0;
  for (let i = 0; i < entradas; i++) {
    if (pos + 46 > zip.length || zip.readUInt32LE(pos) !== 0x02014b50) return null;
    bytes += zip.readUInt32LE(pos + 24);
    pos += 46 + zip.readUInt16LE(pos + 28) + zip.readUInt16LE(pos + 30) + zip.readUInt16LE(pos + 32);
  }
  return { entradas, bytes };
}

export function leerInformeXls(contenido: Buffer): InformeLeido {
  const esOle2 = contenido.length >= 8 && contenido.subarray(0, 8).equals(MAGIC_OLE2);
  const esZip = contenido.length >= 4 && contenido.subarray(0, 4).equals(MAGIC_ZIP);
  if (!esOle2 && !esZip) {
    throw new ErrorDeLectura("El archivo no es un Excel (.xls) del ICC. Hay que subir el informe tal como lo exporta el ICC.");
  }

  if (esZip) {
    const z = tamanoDescomprimidoZip(contenido);
    if (!z || z.entradas > MAX_ENTRADAS_ZIP || z.bytes > MAX_DESCOMPRIMIDO) {
      throw new ErrorDeLectura("El archivo no es un informe del ICC: su contenido es demasiado grande o no se puede leer.");
    }
  }

  let libro: XLSX.WorkBook;
  try {
    // Solo valores: ni fórmulas, ni estilos, ni HTML. Y solo la primera hoja.
    libro = XLSX.read(contenido, { type: "buffer", sheets: 0, cellFormula: false, cellHTML: false, cellText: false });
  } catch {
    throw new ErrorDeLectura("No se pudo abrir el archivo como Excel. Hay que subir el informe tal como lo exporta el ICC.");
  }

  if (HOJAS_APP_ESCRITORIO.every((h) => libro.SheetNames.includes(h))) {
    throw new ErrorDeLectura(
      "Este archivo es la planilla que genera la app de escritorio, no el informe que descarga el ICC. Sube el archivo original del ICC (columnas Tiempo Log, Evento y Falla).",
    );
  }

  // SIEMPRE la primera hoja: su nombre es autogenerado (tmp4587) y cambia en cada exportación.
  const nombreHoja = libro.SheetNames[0];
  const hoja = nombreHoja ? libro.Sheets[nombreHoja] : undefined;
  if (!hoja) throw new ErrorDeLectura("El archivo no tiene hojas.");

  const tabla = XLSX.utils.sheet_to_json<unknown[]>(hoja, { header: 1, raw: true, defval: "", blankrows: true });
  if (tabla.length < 2) throw new ErrorDeLectura(`La hoja '${nombreHoja}' no tiene filas de datos.`);

  if (tabla.length - 1 > MAX_FILAS) {
    throw new ErrorDeLectura(
      `El archivo trae ${(tabla.length - 1).toLocaleString("es-CL")} filas; un informe del ICC trae como máximo 10.000. Revisa que sea el archivo correcto.`,
    );
  }

  const columnas = (tabla[0] ?? []).map((c) => String(c ?? "").trim());
  while (columnas.length && !columnas[columnas.length - 1]) columnas.pop(); // el rango de la hoja trae columnas vacías de más
  const norm = columnas.map((c) => c.toLowerCase());
  const iT = norm.indexOf(COL_TIEMPO);
  const iE = norm.indexOf(COL_EVENTO);
  const iF = norm.indexOf(COL_FALLA);
  if (iT < 0 || iE < 0) {
    throw new ErrorDeLectura(
      "El archivo no trae las columnas 'Tiempo Log' y 'Evento'. Debe ser el informe de riego tal como lo exporta el ICC.",
    );
  }

  const fecha1904 = Boolean(libro.Workbook?.WBProps?.date1904);
  const filas: FilaInforme[] = [];
  let filasVacias = 0;
  for (let r = 1; r < tabla.length; r++) {
    const fila = tabla[r] ?? [];
    const t = fila[iT];
    const evento = String(fila[iE] ?? "").trim();
    if (!evento && (t == null || t === "")) {
      filasVacias += 1; // suele haber filas vacías al final
      continue;
    }
    if (evento.length > MAX_LARGO_EVENTO) {
      throw new ErrorDeLectura(`La fila ${r + 1} tiene un texto de evento demasiado largo: no es un informe del ICC.`);
    }
    filas.push({
      fila: r + 1, // +1: coincide con el número de fila que se ve en Excel
      ts: aReloj(t, fecha1904),
      evento,
      falla: iF >= 0 ? String(fila[iF] ?? "").trim() : "",
    });
  }
  if (!filas.length) throw new ErrorDeLectura(`La hoja '${nombreHoja}' no tiene filas de datos.`);

  return {
    sha256: createHash("sha256").update(contenido).digest("hex"),
    hoja: nombreHoja,
    columnas,
    filas,
    filasVacias,
  };
}
