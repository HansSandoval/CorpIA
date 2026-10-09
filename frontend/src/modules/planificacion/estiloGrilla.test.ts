/**
 * Pruebas del estilo de la planilla. Sin dependencias; se corren con:
 *   node --experimental-strip-types --test src/modules/planificacion/estiloGrilla.test.ts
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  FONDO_LARGO,
  HORAS_TOPE,
  MEDIDAS,
  MEDIDAS_MOVIL,
  META_REPOSICION,
  intensidadRiego,
  tonoCelda,
} from "./estiloGrilla.ts";

function luminancia(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contraste(a: string, b: string): number {
  const [x, y] = [luminancia(a), luminancia(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

const HORAS = [0.5, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 12, 24];

test("el número se lee sobre cualquier relleno (contraste AA, 4,5:1)", () => {
  for (const horas of HORAS) {
    for (const pasado of [false, true]) {
      for (const manual of [false, true]) {
        for (const largo of [false, true]) {
          const t = tonoCelda({ horas, pasado, manual, largo });
          assert.ok(t.fondo, `sin fondo con ${horas} h`);
          const c = contraste(t.texto, t.fondo as string);
          assert.ok(c >= 4.5, `${horas} h pasado=${pasado} largo=${largo}: contraste ${c.toFixed(2)}`);
        }
      }
    }
  }
});

test("más horas, más intenso; y se distinguen los pasos habituales", () => {
  let antes = -1;
  for (const horas of [0.5, 1, 2, 3, 4, 5, 6]) {
    const i = intensidadRiego(horas, false);
    assert.ok(i > antes, `${horas} h no es más intenso que el paso anterior`);
    antes = i;
  }
  assert.notEqual(
    tonoCelda({ horas: 2, pasado: false, manual: false, largo: false }).fondo,
    tonoCelda({ horas: 4, pasado: false, manual: false, largo: false }).fondo,
  );
});

test("sobre el tope de horas el tono no sigue subiendo", () => {
  assert.equal(intensidadRiego(HORAS_TOPE, false), intensidadRiego(24, false));
});

test("un día pasado se ve más apagado que el mismo riego a futuro", () => {
  for (const horas of HORAS) {
    assert.ok(intensidadRiego(horas, true) < intensidadRiego(horas, false));
  }
});

test("celda sin riego queda en blanco, sin contorno", () => {
  for (const horas of [null, 0]) {
    const t = tonoCelda({ horas, pasado: false, manual: true, largo: false });
    assert.equal(t.fondo, null);
    assert.equal(t.contorno, null);
  }
});

test("lo escrito a mano lleva contorno; lo automático, no", () => {
  assert.ok(tonoCelda({ horas: 2, pasado: false, manual: true, largo: false }).contorno);
  assert.equal(tonoCelda({ horas: 2, pasado: false, manual: false, largo: false }).contorno, null);
});

test("el riego largo se pinta café, con o sin horas", () => {
  assert.equal(tonoCelda({ horas: 6, pasado: false, manual: false, largo: true }).fondo, FONDO_LARGO);
  const vacio = tonoCelda({ horas: null, pasado: false, manual: false, largo: true });
  assert.ok(vacio.fondo && vacio.contorno, "un riego largo sin horas igual se marca");
});

test("en el teléfono caben más días a la vista y las filas dan para el dedo", () => {
  // 360 px es un teléfono angosto: descontada la columna fija del bloque,
  // tienen que verse al menos 5 días sin desplazar.
  assert.ok(Math.floor((360 - MEDIDAS_MOVIL.colBloque) / MEDIDAS_MOVIL.colDia) >= 5);
  assert.ok(MEDIDAS_MOVIL.colBloque < MEDIDAS.colBloque);
  assert.ok(MEDIDAS_MOVIL.altoFila >= 40, "fila de al menos 40 px para tocar");
  for (const m of [MEDIDAS, MEDIDAS_MOVIL]) assert.ok(m.fuenteCelda >= 13, "números de al menos 13 px");
});

test("la zona meta de reposición contiene el 100% y cabe en la barra", () => {
  assert.ok(META_REPOSICION.desde < 100 && 100 < META_REPOSICION.hasta);
  assert.ok(META_REPOSICION.hasta < META_REPOSICION.tope);
});
