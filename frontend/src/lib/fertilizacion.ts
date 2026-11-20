/**
 * Fertilización (fertirriego) — cálculos puros. De la dosis mensual por
 * hectárea del programa de la asesoría sale cuánto le toca a cada bloque, en
 * cuántos riegos se reparte y cuánto va en el riego de hoy, ya en la unidad
 * de terreno (sacos de 25 kg, litros y ml).
 *
 * Regla base: una aplicación siempre va en un riego del bloque; un riego puede
 * ir sin fertilizante. Por eso `ordenDelDia` solo propone para bloques que
 * riegan ese día.
 *
 * Qué manda cuando la app y el libro no dicen lo mismo: hectáreas y mm/riego
 * salen de la app; la cuenta contable sale de la hoja BD del libro. Lo que no
 * calza se lista en `noCalza`. Ver docs/FERTILIZACION-DISEÑO.md.
 */
import type { Bloque, FertAplicacion, FertProducto, FertSector, Fertilizacion } from "../api/types";

/** Productos del libro con las reglas de la hoja PROGRAMA (notas al pie) como datos. Editables desde «ajustes». */
export const PRODUCTOS_FERT: FertProducto[] = [
  { id: "sulfato", nombre: "Sulfato de amonio", unidad: "kg", unidadPrograma: "kg/ha", densidad: null, sacoKg: 25, paso: 1, topeKgHaMm: null, riegos: 4, estanqueAparte: false, precio: null, activo: true },
  { id: "potasio", nombre: "Nitrato de potasio", unidad: "kg", unidadPrograma: "kg/ha", densidad: null, sacoKg: 25, paso: 1, topeKgHaMm: 2, riegos: 1, estanqueAparte: false, precio: null, activo: true },
  { id: "calcio", nombre: "Nitrato de calcio", unidad: "kg", unidadPrograma: "kg/ha", densidad: null, sacoKg: 25, paso: 1, topeKgHaMm: null, riegos: 2, estanqueAparte: true, precio: null, activo: true },
  { id: "amonio", nombre: "Nitrato de amonio", unidad: "L", unidadPrograma: "kg/ha", densidad: 1.2, sacoKg: null, paso: 1, topeKgHaMm: null, riegos: 2, estanqueAparte: false, precio: null, activo: true },
  { id: "dmpp", nombre: "Novatec", unidad: "L", unidadPrograma: "cc/ha", densidad: null, sacoKg: null, paso: 0.1, topeKgHaMm: null, riegos: 1, estanqueAparte: false, precio: null, activo: true },
  { id: "fosforico", nombre: "Ácido fosfórico", unidad: "L", unidadPrograma: "kg/ha", densidad: 1.6, sacoKg: null, paso: 0.1, topeKgHaMm: null, riegos: 2, estanqueAparte: false, precio: null, activo: true },
  { id: "magnesio", nombre: "Nitrato de magnesio", unidad: "kg", unidadPrograma: "kg/ha", densidad: null, sacoKg: 25, paso: 1, topeKgHaMm: null, riegos: 1, estanqueAparte: false, precio: null, activo: true },
];

/** Cuánto de la unidad de aplicación sale por cada unidad de la dosis del programa (densidad, cc → L). */
export function factorDe(p: Pick<FertProducto, "unidad" | "unidadPrograma" | "densidad">): number {
  const d = p.densidad && p.densidad > 0 ? p.densidad : 1;
  const enLitros = p.unidadPrograma === "cc/ha" ? 1 / 1000 : p.unidadPrograma === "L/ha" ? 1 : null; // litros por unidad de dosis
  if (enLitros != null) return p.unidad === "L" ? enLitros : enLitros * d;
  return p.unidad === "kg" ? 1 : 1 / d; // dosis en kg/ha
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

export const sectorFert = (b: Pick<Bloque, "sector">): FertSector => (b.sector === "Clonal" ? "clonal" : "adulto");

/** mm que aporta un riego del bloque: el de la app; si la app no lo tiene, el del libro. */
export function mmRiego(b: Bloque, f: Pick<Fertilizacion, "libro">): number {
  return b.mmPorRiego > 0 ? b.mmPorRiego : (f.libro[b.id]?.mm ?? 0);
}

/** Lo que le toca al bloque en el mes, en la unidad del producto. */
export function totalMes(f: Fertilizacion, b: Bloque, p: FertProducto, mes: string): number {
  const dosis = f.programa[sectorFert(b)]?.[mes]?.[p.id] ?? 0;
  return r3(dosis * factorDe(p) * (b.superficieHa ?? 0));
}

/** En cuántos riegos se reparte el total del mes. */
export function riegosDelMes(p: FertProducto, total: number, ha: number, mm: number): number {
  if (total <= 0) return 0;
  if (p.topeKgHaMm != null) {
    const tope = p.topeKgHaMm * mm * ha;
    return tope > 0 ? Math.max(1, Math.ceil(total / tope - 1e-9)) : 1;
  }
  // En sacos no tiene sentido repartir en más riegos que sacos.
  if (p.sacoKg) return Math.min(Math.max(1, p.riegos), Math.max(1, Math.round(total / p.sacoKg)));
  return Math.max(1, p.riegos);
}

/** Lleva una cantidad a lo que se mide en terreno: sacos cerrados, kilos enteros, litros o décimas de litro. */
export function redondearTerreno(p: FertProducto, x: number): number {
  if (!(x > 0)) return 0;
  if (p.sacoKg && x >= p.sacoKg / 2) return Math.max(1, Math.round(x / p.sacoKg)) * p.sacoKg;
  return r3(Math.max(1, Math.round(x / p.paso)) * p.paso);
}

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`;
const coma = (n: number) => String(r3(n)).replace(".", ",");

/** "1 saco", "2 sacos + 6 kg", "900 ml", "1 lt + 300 ml", "30 lt". */
export function textoTerreno(p: FertProducto, x: number | null): string {
  if (x == null) return "";
  if (p.unidad === "kg") {
    if (!p.sacoKg || x < p.sacoKg) return `${coma(x)} kg`;
    const sacos = Math.floor(x / p.sacoKg + 1e-9);
    const resto = r3(x - sacos * p.sacoKg);
    return resto > 0 ? `${plural(sacos, "saco", "sacos")} + ${coma(resto)} kg` : plural(sacos, "saco", "sacos");
  }
  const litros = Math.floor(x + 1e-9);
  const ml = Math.round((x - litros) * 1000);
  if (litros === 0) return `${ml} ml`;
  return ml > 0 ? `${litros} lt + ${ml} ml` : `${litros} lt`;
}

/** Siguiente cantidad hacia arriba o abajo: de saco en saco desde un saco, y bajo eso en el paso del producto. */
export function moverDosis(p: FertProducto, x: number, sentido: 1 | -1): number {
  const s = p.sacoKg;
  if (s && (x > s || (x === s && sentido === 1))) {
    return (sentido === 1 ? Math.floor(x / s + 1e-9) + 1 : Math.ceil(x / s - 1e-9) - 1) * s;
  }
  return r3(Math.max(p.paso, Math.round((x + sentido * p.paso) / p.paso) * p.paso));
}

export interface Avance {
  total: number;
  /** Aplicado y confirmado. */
  aplicado: number;
  /** Aplicado + lo que ya está en alguna orden sin confirmar. */
  comprometido: number;
  aplicaciones: FertAplicacion[];
}

/** Lo programado y lo aplicado de un bloque, un producto y un mes. */
export function avance(f: Fertilizacion, b: Bloque, p: FertProducto, mes: string): Avance {
  const aplicaciones = f.aplicaciones.filter((a) => a.bloqueId === b.id && a.productoId === p.id && a.mes === mes);
  let aplicado = 0;
  let comprometido = 0;
  for (const a of aplicaciones) {
    aplicado += a.real ?? 0;
    comprometido += a.real ?? a.dosis ?? 0;
  }
  return { total: totalMes(f, b, p, mes), aplicado: r3(aplicado), comprometido: r3(comprometido), aplicaciones };
}

/**
 * Cuánto conviene poner en el riego de hoy; 0 = el mes ya está cubierto.
 * Un resto menor que medio saco (o que el 10 % del mes) no se persigue: la
 * diferencia queda a la vista en el avance del mes.
 */
export function dosisSugerida(p: FertProducto, total: number, comprometido: number, ha: number, mm: number): number {
  const saldo = total - comprometido;
  if (total <= 0 || saldo <= total * 0.1) return 0;
  const porRiego = total / riegosDelMes(p, total, ha, mm);
  const enSacos = p.sacoKg != null && porRiego >= p.sacoKg / 2;
  if (enSacos ? saldo < p.sacoKg! / 2 : saldo < p.paso / 2) return 0;
  return redondearTerreno(p, Math.min(porRiego, saldo));
}

export interface FilaOrden {
  bloque: Bloque;
  producto: FertProducto;
  /** La aplicación guardada para ese día, si ya está en la orden o aplicada. */
  aplicacion: FertAplicacion | null;
  /** Lo que se propone poner; 0 si no hay nada pendiente. */
  sugerida: number;
  total: number;
  comprometido: number;
}

/**
 * Orden del día: por cada bloque que riega en `fecha`, lo que ya está en la
 * orden más lo que le toca hoy del pendiente del mes. Lo guardado para ese día
 * aparece aunque el bloque no figure regando (registro traído del libro).
 *
 * `riegosRestantes` (bloque → riegos planificados del mes desde hoy, incluido
 * hoy) reparte lo pendiente entre esos riegos, como se hace en terreno: si
 * alcanzan, un producto por riego (el que más aplicaciones debe); si no, los
 * que hagan falta. Un producto de estanque aparte va solo, salvo en el último
 * riego del mes. Sin `riegosRestantes` se propone todo lo pendiente.
 */
export function ordenDelDia(
  f: Fertilizacion,
  bloques: Bloque[],
  horasRiego: Record<string, number>,
  fecha: string,
  riegosRestantes?: Record<string, number>,
): FilaOrden[] {
  const mes = fecha.slice(0, 7);
  const filas: FilaOrden[] = [];
  for (const b of bloques) {
    const riega = (horasRiego[b.id] ?? 0) > 0;
    const delBloque: (FilaOrden & { faltan: number })[] = [];
    for (const p of f.productos) {
      const aplicacion = f.aplicaciones.find((a) => a.bloqueId === b.id && a.productoId === p.id && a.fecha === fecha) ?? null;
      if (!aplicacion && (!riega || !p.activo)) continue;
      const av = avance(f, b, p, aplicacion?.mes ?? mes);
      const ha = b.superficieHa ?? 0;
      const mm = mmRiego(b, f);
      const sugerida = aplicacion ? 0 : dosisSugerida(p, av.total, av.comprometido, ha, mm);
      if (!aplicacion && sugerida <= 0) continue;
      const hechas = av.aplicaciones.filter((x) => x.real != null || x.dosis != null).length;
      const faltan = Math.max(1, riegosDelMes(p, av.total, ha, mm) - hechas);
      delBloque.push({ bloque: b, producto: p, aplicacion, sugerida, total: av.total, comprometido: av.comprometido, faltan });
    }
    const restantes = riegosRestantes?.[b.id];
    const propuestas = delBloque.filter((x) => !x.aplicacion);
    let hoy = propuestas;
    if (restantes != null && restantes > 0 && propuestas.length > 0) {
      const yaHoy = delBloque.length - propuestas.length;
      const porDia = Math.max(1, Math.ceil(propuestas.reduce((a, x) => a + x.faltan, 0) / restantes));
      const cupo = Math.max(0, porDia - yaHoy);
      const orden = [...propuestas].sort((x, y) => y.faltan - x.faltan);
      const ultimo = restantes <= 1;
      const aparte = orden.filter((x) => x.producto.estanqueAparte);
      const resto = orden.filter((x) => !x.producto.estanqueAparte);
      if (ultimo) hoy = orden;
      else if (cupo === 1 && yaHoy === 0 && aparte.length && (!resto.length || aparte[0].faltan >= resto[0].faltan)) hoy = [aparte[0]];
      else hoy = resto.slice(0, cupo);
    }
    const elegidas = new Set(hoy);
    for (const x of delBloque) {
      if (!x.aplicacion && !elegidas.has(x)) continue;
      const { faltan: _f, ...fila } = x;
      filas.push(fila);
    }
  }
  return filas;
}

/** Riegos planificados de cada bloque desde `fecha` hasta fin de mes, incluido ese día. */
export function contarRiegosRestantes(horasPorDia: Record<string, Record<string, number>>, fecha: string): Record<string, number> {
  const mes = fecha.slice(0, 7);
  const out: Record<string, number> = {};
  for (const [dia, horas] of Object.entries(horasPorDia)) {
    if (dia < fecha || dia.slice(0, 7) !== mes) continue;
    for (const [id, h] of Object.entries(horas)) if (h > 0) out[id] = (out[id] ?? 0) + 1;
  }
  return out;
}

/** Productos que no pueden compartir estanque con otros ese día en ese bloque. */
export function mezclaProhibida(filas: FilaOrden[]): Set<string> {
  const porBloque = new Map<string, FilaOrden[]>();
  for (const fila of filas) if (fila.aplicacion) porBloque.set(fila.bloque.id, [...(porBloque.get(fila.bloque.id) ?? []), fila]);
  const mal = new Set<string>();
  for (const [bloqueId, enOrden] of porBloque) {
    if (enOrden.length > 1 && enOrden.some((x) => x.producto.estanqueAparte)) mal.add(bloqueId);
  }
  return mal;
}

export interface GrupoNoCalza {
  id: string;
  titulo: string;
  columnas: string[];
  filas: string[][];
}

const NOM_MES_FERT: Record<string, string> = { "09": "septiembre", "10": "octubre", "11": "noviembre", "12": "diciembre", "01": "enero", "02": "febrero", "03": "marzo", "04": "abril" };
export const nombreMes = (mes: string) => `${NOM_MES_FERT[mes.slice(5, 7)] ?? mes} ${mes.slice(0, 4)}`;
const fechaCorta = (f: string) => `${f.slice(8, 10)}-${f.slice(5, 7)}-${f.slice(0, 4)}`;

/**
 * Todo lo que no calza entre el libro, la app y el riego. `mesActual`
 * (YYYY-MM) separa los meses ya cerrados, donde lo no aplicado es una falta.
 */
export function noCalza(f: Fertilizacion, bloques: Bloque[], mesActual: string): GrupoNoCalza[] {
  const prod = new Map(f.productos.map((p) => [p.id, p]));
  const quien = new Map(f.aplicadores.map((x) => [x.id, x.nombre]));
  const cant = (a: FertAplicacion) => `${coma(a.real ?? 0)} ${prod.get(a.productoId)?.unidad ?? ""}`;
  const grupos: GrupoNoCalza[] = [];

  const sinRiego = f.aplicaciones.filter((a) => a.riegoIcc === false);
  grupos.push({
    id: "sin-riego",
    titulo: "Aplicado en un día sin riego del bloque en el ICC",
    columnas: ["Bloque", "Producto", "Fecha", "Aplicado", "Aplicador"],
    filas: sinRiego.map((a) => [a.bloqueId, prod.get(a.productoId)?.nombre ?? a.productoId, fechaCorta(a.fecha!), cant(a), a.aplicadorId ? (quien.get(a.aplicadorId) ?? "") : ""]),
  });

  const ha: string[][] = [];
  const mm: string[][] = [];
  for (const b of bloques) {
    const l = f.libro[b.id];
    if (!l) continue;
    if (Math.abs((b.superficieHa ?? 0) - l.ha) > 0.006) ha.push([b.id, coma(b.superficieHa ?? 0), coma(l.ha)]);
    if (b.mmPorRiego <= 0) mm.push([b.id, "sin dato", coma(l.mm)]);
    else if (Math.abs(b.mmPorRiego - l.mm) > 0.02) mm.push([b.id, coma(Math.round(b.mmPorRiego * 100) / 100), coma(l.mm)]);
  }
  grupos.push({ id: "ha", titulo: "Hectáreas distintas", columnas: ["Bloque", "App", "Libro"], filas: ha });
  grupos.push({ id: "mm", titulo: "mm por riego distintos", columnas: ["Bloque", "App", "Libro"], filas: mm });

  grupos.push({
    id: "cuenta",
    titulo: "Cuenta de las hojas de producto distinta a la del bloque",
    columnas: ["Bloque", "Cuenta", "Hojas"],
    filas: Object.entries(f.cuentasHoja)
      .filter(([b, c]) => f.libro[b]?.cuenta !== c)
      .map(([b, c]) => [b, String(f.libro[b]?.cuenta ?? ""), String(c)]),
  });

  const desde = `${f.meses[0]}-01`;
  const hasta = `${f.meses[f.meses.length - 1]}-31`;
  const fechas = f.aplicaciones.filter((a) => a.origen === "libro" && (a.fecha == null || a.fecha < desde || a.fecha > hasta || a.textoLibro));
  grupos.push({
    id: "registro",
    titulo: "Registros del libro con fecha o cantidad mal escrita",
    columnas: ["Bloque", "Producto", "Mes", "Escrito", "Aplicado"],
    filas: fechas.map((a) => [a.bloqueId, prod.get(a.productoId)?.nombre ?? a.productoId, nombreMes(a.mes), a.textoLibro ?? (a.fecha ? fechaCorta(a.fecha) : "sin fecha"), cant(a)]),
  });

  const cerrados: string[][] = [];
  for (const mes of f.meses.filter((m) => m < mesActual)) {
    for (const p of f.productos.filter((x) => x.activo)) {
      let total = 0;
      let aplicado = 0;
      for (const b of bloques) {
        const av = avance(f, b, p, mes);
        total += av.total;
        aplicado += av.aplicado;
      }
      if (total <= 0 && aplicado <= 0) continue;
      const dif = total > 0 ? (aplicado - total) / total : 1;
      if (Math.abs(dif) <= 0.1) continue;
      cerrados.push([nombreMes(mes), p.nombre, `${coma(Math.round(total))} ${p.unidad}`, `${coma(Math.round(aplicado))} ${p.unidad}`, `${dif > 0 ? "+" : ""}${Math.round(dif * 100)} %`]);
    }
  }
  grupos.push({ id: "cerrados", titulo: "Meses cerrados fuera de ±10 %", columnas: ["Mes", "Producto", "Programado", "Aplicado", "Diferencia"], filas: cerrados });

  return grupos.filter((g) => g.filas.length > 0);
}
