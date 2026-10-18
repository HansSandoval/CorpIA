import { test } from "node:test";
import assert from "node:assert/strict";
import { formatearNumeroChileno, leerNumeroChileno } from "./numeroChileno.ts";

test("lee números con coma decimal, puntos de miles, signo y unidad", () => {
  assert.deepEqual(leerNumeroChileno("85,3"), { prefijo: "", valor: 85.3, decimales: 1, sufijo: "" });
  assert.deepEqual(leerNumeroChileno("1.234"), { prefijo: "", valor: 1234, decimales: 0, sufijo: "" });
  assert.deepEqual(leerNumeroChileno("12.345,67"), { prefijo: "", valor: 12345.67, decimales: 2, sufijo: "" });
  assert.deepEqual(leerNumeroChileno("100%"), { prefijo: "", valor: 100, decimales: 0, sufijo: "%" });
  assert.deepEqual(leerNumeroChileno("+3,2%"), { prefijo: "+", valor: 3.2, decimales: 1, sufijo: "%" });
  assert.deepEqual(leerNumeroChileno("−6,4%"), { prefijo: "−", valor: 6.4, decimales: 1, sufijo: "%" });
  assert.deepEqual(leerNumeroChileno("-6,4%"), { prefijo: "−", valor: 6.4, decimales: 1, sufijo: "%" });
  assert.deepEqual(leerNumeroChileno("0,0 h"), { prefijo: "", valor: 0, decimales: 1, sufijo: " h" });
  assert.deepEqual(leerNumeroChileno("0"), { prefijo: "", valor: 0, decimales: 0, sufijo: "" });
});

test("lo que no es un número se deja tal cual", () => {
  for (const t of ["—", "", "sin datos", "12 de 30", "10:30", "1.5", "3,2,1", "a1", "6 riegos fuera"]) {
    assert.equal(leerNumeroChileno(t), null, JSON.stringify(t));
  }
});

test("al terminar la animación el texto es idéntico al original (mismo formato)", () => {
  for (const t of ["85,3", "1.234", "12.345,67", "0,0", "100", "7", "0,05"]) {
    const l = leerNumeroChileno(t)!;
    assert.equal(formatearNumeroChileno(l.valor, l.decimales), t, t);
  }
});
