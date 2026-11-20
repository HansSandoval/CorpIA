import { test } from "node:test";
import assert from "node:assert/strict";
import type { Bloque, FertAplicacion, Fertilizacion } from "../api/types.ts";
import {
  PRODUCTOS_FERT,
  avance,
  contarRiegosRestantes,
  factorDe,
  dosisSugerida,
  mezclaProhibida,
  moverDosis,
  noCalza,
  ordenDelDia,
  redondearTerreno,
  riegosDelMes,
  textoTerreno,
  totalMes,
} from "./fertilizacion.ts";

const P = Object.fromEntries(PRODUCTOS_FERT.map((p) => [p.id, p]));

const bloque = (id: string, ha: number, mm: number, sector = id.slice(0, 3)): Bloque => ({
  id,
  codigo: id,
  campoId: "la-redonda",
  sector,
  orientacion: sector === "Clonal" ? null : (id.slice(-1) as "O" | "P"),
  especie: "",
  variedad: "",
  anioPlantacion: null,
  superficieHa: ha,
  ppSistemaMmh: 2.67,
  horasNormales: 2,
  mmPorRiego: mm,
  caudalLs: 10,
});

const B6001 = bloque("6001P", 2.22, 5.34);
const B6004 = bloque("6004P", 1.4, 5.34);
const B6253 = bloque("6253P", 2.25, 5.34);
const B7504 = bloque("7504O", 0.72, 6.675);
const CLONAL = bloque("Proyecto(B1)", 7.57, 0, "Clonal");

const datos = (aplicaciones: FertAplicacion[] = []): Fertilizacion => ({
  temporada: "2026-2027",
  meses: ["2026-09", "2026-10", "2026-11"],
  productos: PRODUCTOS_FERT,
  programa: {
    adulto: {
      "2026-09": { potasio: 14, amonio: 33, dmpp: 187 },
      "2026-10": { sulfato: 20, potasio: 23, calcio: 22, amonio: 55, dmpp: 580 },
      "2026-11": { sulfato: 76, potasio: 56, calcio: 33, dmpp: 985 },
    },
    clonal: { "2026-11": { sulfato: 91, potasio: 32 } },
  },
  libro: { "6001P": { cuenta: 19221, ha: 2.22, mm: 5.34 }, "Proyecto(B1)": { cuenta: 19230, ha: 7.57, mm: 1.33 } },
  cuentasHoja: {},
  icc: { desde: "2026-09-15", hasta: "2026-10-30" },
  aplicadores: [{ id: "a1", nombre: "Felipe", activo: true }],
  aplicaciones,
});

const ap = (x: Partial<FertAplicacion> & Pick<FertAplicacion, "bloqueId" | "productoId" | "mes">): FertAplicacion => ({
  id: `${x.bloqueId}-${x.productoId}-${x.fecha}`,
  fecha: null,
  dosis: null,
  real: null,
  aplicadorId: null,
  origen: "app",
  riegoIcc: null,
  ...x,
});

test("el total del bloque es dosis × ha, en la unidad en que se aplica", () => {
  const f = datos();
  assert.equal(totalMes(f, B6001, P.amonio, "2026-09"), 61.05); // 33 kg/ha ÷ 1,2 = 27,5 L/ha × 2,22 ha
  assert.equal(totalMes(f, B6253, P.dmpp, "2026-10"), 1.305); // 580 cc/ha × 2,25 ha
  assert.equal(totalMes(f, B6004, P.sulfato, "2026-10"), 28);
  assert.equal(totalMes(f, B6001, P.sulfato, "2026-09"), 0); // sin dosis ese mes
  assert.equal(totalMes(f, CLONAL, P.potasio, "2026-11"), 242.24); // programa del clonal, no el del adulto
});

test("el potasio se reparte según el tope de 2 kg/ha por mm de riego", () => {
  // 6001P en noviembre: 124 kg; tope 2 × 5,34 × 2,22 = 23,7 kg por riego
  assert.equal(riegosDelMes(P.potasio, 124.32, 2.22, 5.34), 6);
  // 7504O: 40 kg; tope 9,6 kg → 5 riegos de 8 kg, como en el libro
  assert.equal(riegosDelMes(P.potasio, 40.32, 0.72, 6.675), 5);
  assert.equal(dosisSugerida(P.potasio, 40.32, 0, 0.72, 6.675), 8);
  // el clonal no tiene mm/riego en la app: usa el del libro (1,33)
  assert.equal(riegosDelMes(P.potasio, 242.24, 7.57, 1.33), 13);
});

test("los sólidos se proponen en sacos cerrados y no en más riegos que sacos", () => {
  assert.equal(riegosDelMes(P.sulfato, 28, 1.4, 5.34), 1);
  assert.equal(dosisSugerida(P.sulfato, 28, 0, 1.4, 5.34), 25); // «1 saco» de la orden del 30-oct
  assert.equal(riegosDelMes(P.sulfato, 168.72, 2.22, 5.34), 4);
  assert.equal(dosisSugerida(P.sulfato, 168.72, 0, 2.22, 5.34), 50);
  assert.equal(dosisSugerida(P.sulfato, 28, 25, 1.4, 5.34), 0); // quedan 3 kg: no se persigue
});

test("el DMPP va entero en un riego y el amonio en dos", () => {
  assert.equal(dosisSugerida(P.dmpp, 1.305, 0, 2.25, 5.34), 1.3);
  assert.equal(dosisSugerida(P.amonio, 61.05, 0, 2.22, 5.34), 31);
  assert.equal(dosisSugerida(P.amonio, 61.05, 30, 2.22, 5.34), 31);
  assert.equal(dosisSugerida(P.amonio, 61.05, 62, 2.22, 5.34), 0);
});

test("las cantidades se escriben como en la orden del fundo", () => {
  assert.equal(textoTerreno(P.sulfato, 25), "1 saco");
  assert.equal(textoTerreno(P.sulfato, 50), "2 sacos");
  assert.equal(textoTerreno(P.potasio, 31), "1 saco + 6 kg");
  assert.equal(textoTerreno(P.potasio, 8), "8 kg");
  assert.equal(textoTerreno(P.dmpp, 1.3), "1 lt + 300 ml");
  assert.equal(textoTerreno(P.dmpp, 0.9), "900 ml");
  assert.equal(textoTerreno(P.amonio, 30), "30 lt");
  assert.equal(redondearTerreno(P.dmpp, 0.709), 0.7);
  assert.equal(redondearTerreno(P.potasio, 20.7), 25);
});

test("subir y bajar la dosis va de saco en saco, o en el paso del producto", () => {
  assert.equal(moverDosis(P.sulfato, 25, 1), 50);
  assert.equal(moverDosis(P.sulfato, 50, -1), 25);
  assert.equal(moverDosis(P.sulfato, 25, -1), 24);
  assert.equal(moverDosis(P.potasio, 8, 1), 9);
  assert.equal(moverDosis(P.dmpp, 1.3, 1), 1.4);
  assert.equal(moverDosis(P.dmpp, 0.1, -1), 0.1);
  assert.equal(moverDosis(P.amonio, 31, -1), 30);
});

test("la orden del día solo propone para los bloques que riegan ese día", () => {
  const f = datos();
  const filas = ordenDelDia(f, [B6001, B6004], { "6004P": 2 }, "2026-10-30");
  assert.deepEqual([...new Set(filas.map((x) => x.bloque.id))], ["6004P"]);
  assert.deepEqual(
    filas.map((x) => [x.producto.id, textoTerreno(x.producto, x.sugerida)]),
    [["sulfato", "1 saco"], ["potasio", "11 kg"], ["calcio", "1 saco"], ["amonio", "32 lt"], ["dmpp", "800 ml"]],
  );
});

test("lo que ya está en la orden o aplicado descuenta del mes y no se vuelve a proponer", () => {
  const f = datos([
    ap({ bloqueId: "6004P", productoId: "sulfato", mes: "2026-10", fecha: "2026-10-30", dosis: 25 }),
    ap({ bloqueId: "6004P", productoId: "amonio", mes: "2026-10", fecha: "2026-10-12", dosis: 32, real: 30 }),
  ]);
  const av = avance(f, B6004, P.amonio, "2026-10");
  assert.equal(av.aplicado, 30);
  const filas = ordenDelDia(f, [B6004], { "6004P": 2 }, "2026-10-30");
  const sulfato = filas.find((x) => x.producto.id === "sulfato")!;
  assert.equal(sulfato.aplicacion?.dosis, 25);
  assert.equal(sulfato.sugerida, 0);
  assert.equal(filas.find((x) => x.producto.id === "amonio")!.sugerida, 32); // quedan 34 L de 64
  // otro día del mes, el sulfato ya comprometido no se propone
  assert.equal(ordenDelDia(f, [B6004], { "6004P": 2 }, "2026-10-31").some((x) => x.producto.id === "sulfato"), false);
});

test("un registro guardado para el día aparece aunque el bloque no figure regando", () => {
  const f = datos([ap({ bloqueId: "7504O", productoId: "potasio", mes: "2026-10", fecha: "2026-10-26", real: 2, origen: "libro", riegoIcc: false })]);
  const filas = ordenDelDia(f, [B7504], {}, "2026-10-26");
  assert.equal(filas.length, 1);
  assert.equal(filas[0].aplicacion?.real, 2);
});

test("el nitrato de calcio no comparte estanque con otro producto", () => {
  const f = datos([
    ap({ bloqueId: "6004P", productoId: "calcio", mes: "2026-10", fecha: "2026-10-30", dosis: 25 }),
    ap({ bloqueId: "6004P", productoId: "sulfato", mes: "2026-10", fecha: "2026-10-30", dosis: 25 }),
    ap({ bloqueId: "6001P", productoId: "calcio", mes: "2026-10", fecha: "2026-10-30", dosis: 50 }),
  ]);
  const filas = ordenDelDia(f, [B6001, B6004], { "6001P": 2, "6004P": 2 }, "2026-10-30");
  assert.deepEqual([...mezclaProhibida(filas)], ["6004P"]);
});

test("lo que no calza: riego, datos del libro, registros y meses cerrados", () => {
  const f = datos([
    ap({ bloqueId: "7504O", productoId: "potasio", mes: "2026-10", fecha: "2026-10-26", real: 2, origen: "libro", riegoIcc: false, aplicadorId: "a1" }),
    ap({ bloqueId: "6001P", productoId: "amonio", mes: "2026-09", fecha: "2009-10-01", real: 13, origen: "libro" }),
  ]);
  f.cuentasHoja = { "6001P": 19220 };
  const grupos = noCalza(f, [bloque("6001P", 2.3, 4), CLONAL], "2026-11");
  const de = (id: string) => grupos.find((g) => g.id === id)?.filas ?? [];
  assert.deepEqual(de("sin-riego"), [["7504O", "Nitrato de potasio", "26-10-2026", "2 kg", "Felipe"]]);
  assert.deepEqual(de("ha"), [["6001P", "2,3", "2,22"]]);
  assert.deepEqual(de("mm"), [["6001P", "4", "5,34"], ["Proyecto(B1)", "sin dato", "1,33"]]);
  assert.deepEqual(de("cuenta"), [["6001P", "19221", "19220"]]);
  assert.equal(de("registro")[0][3], "01-10-2009");
  assert.ok(de("cerrados").some((x) => x[0] === "septiembre 2026" && x[1] === "Nitrato de amonio"));
});

test("con los riegos del mes a la vista, reparte: un producto por riego si alcanzan", () => {
  const f = datos();
  // 6004P en octubre debe sulfato (1), potasio (3: 32,2 kg con tope de 15 kg por riego), calcio (1,
  // estanque aparte), amonio (2) y DMPP (1) = 8 aplicaciones
  const conMuchos = ordenDelDia(f, [B6004], { "6004P": 2 }, "2026-10-01", { "6004P": 12 });
  assert.deepEqual(conMuchos.map((x) => x.producto.id), ["potasio"]); // el que más aplicaciones debe
  // con 3 riegos por delante, van 3 por riego y el calcio no entra en la mezcla
  const conTres = ordenDelDia(f, [B6004], { "6004P": 2 }, "2026-10-20", { "6004P": 3 });
  assert.equal(conTres.length, 3);
  assert.ok(!conTres.some((x) => x.producto.estanqueAparte));
  // en el último riego del mes va todo lo pendiente
  assert.equal(ordenDelDia(f, [B6004], { "6004P": 2 }, "2026-10-31", { "6004P": 1 }).length, 5);
});

test("el calcio sale solo en su riego cuando le toca", () => {
  const f = datos([
    ap({ bloqueId: "6004P", productoId: "amonio", mes: "2026-10", fecha: "2026-10-02", real: 32 }),
    ap({ bloqueId: "6004P", productoId: "amonio", mes: "2026-10", fecha: "2026-10-05", real: 32 }),
    ap({ bloqueId: "6004P", productoId: "sulfato", mes: "2026-10", fecha: "2026-10-08", real: 25 }),
    ap({ bloqueId: "6004P", productoId: "potasio", mes: "2026-10", fecha: "2026-10-11", real: 11 }),
    ap({ bloqueId: "6004P", productoId: "potasio", mes: "2026-10", fecha: "2026-10-12", real: 11 }),
    ap({ bloqueId: "6004P", productoId: "potasio", mes: "2026-10", fecha: "2026-10-13", real: 11 }),
    ap({ bloqueId: "6004P", productoId: "dmpp", mes: "2026-10", fecha: "2026-10-14", real: 0.8 }),
  ]);
  // queda solo el calcio: 30,8 kg, 1 saco en un riego, y va solo
  const filas = ordenDelDia(f, [B6004], { "6004P": 2 }, "2026-10-20", { "6004P": 4 });
  assert.deepEqual(filas.map((x) => x.producto.id), ["calcio"]);
});

test("los riegos restantes se cuentan desde el día, solo del mismo mes", () => {
  const horas = {
    "2026-10-29": { "6001P": 2, "6002P": 0 },
    "2026-10-30": { "6001P": 2, "6002P": 2 },
    "2026-10-31": { "6001P": 0, "6002P": 2 },
    "2026-11-01": { "6001P": 2 },
  };
  assert.deepEqual(contarRiegosRestantes(horas, "2026-10-30"), { "6001P": 1, "6002P": 2 });
});

test("la densidad convierte la dosis del programa a la unidad en que se aplica", () => {
  assert.equal(factorDe({ unidad: "L", unidadPrograma: "kg/ha", densidad: 1.2 }), 1 / 1.2); // nitrato de amonio
  assert.equal(factorDe({ unidad: "L", unidadPrograma: "cc/ha", densidad: null }), 1 / 1000); // Novatec
  assert.equal(factorDe({ unidad: "kg", unidadPrograma: "kg/ha", densidad: null }), 1);
  assert.equal(factorDe({ unidad: "L", unidadPrograma: "L/ha", densidad: null }), 1);
  assert.equal(factorDe({ unidad: "kg", unidadPrograma: "L/ha", densidad: 1.6 }), 1.6);
});

test("un producto eliminado no se propone, pero lo ya aplicado sigue a la vista", () => {
  const f = datos([ap({ bloqueId: "6004P", productoId: "calcio", mes: "2026-10", fecha: "2026-10-30", real: 25 })]);
  f.productos = f.productos.map((p) => (p.id === "calcio" || p.id === "sulfato" ? { ...p, activo: false } : p));
  const filas = ordenDelDia(f, [B6004], { "6004P": 2 }, "2026-10-30");
  assert.ok(filas.some((x) => x.producto.id === "calcio" && x.aplicacion?.real === 25));
  assert.ok(!filas.some((x) => x.producto.id === "sulfato"));
});

test("una cuenta corregida a mano deja de aparecer como cruzada", () => {
  const f = datos();
  f.cuentasHoja = { "6001P": 19220 };
  assert.equal(noCalza(f, [B6001], "2026-09").find((g) => g.id === "cuenta")?.filas.length, 1);
  f.libro["6001P"] = { ...f.libro["6001P"], cuenta: 19220 };
  assert.equal(noCalza(f, [B6001], "2026-09").find((g) => g.id === "cuenta"), undefined);
});
