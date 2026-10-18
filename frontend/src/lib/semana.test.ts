import { test } from "node:test";
import assert from "node:assert/strict";
import { mesDeSemana, moverSemana, primeraSemanaDelMes, semanaDe } from "./semana.ts";

test("el mes de una semana es el de su jueves", () => {
  assert.equal(mesDeSemana(semanaDe("2026-08-05")), "2026-08"); // 3–9 ago
  assert.equal(mesDeSemana(semanaDe("2026-07-30")), "2026-07"); // 27 jul – 2 ago: el jueves es 30 jul
  assert.equal(mesDeSemana(semanaDe("2026-08-31")), "2026-09"); // 31 ago – 6 sep: el jueves es 3 sep
  assert.equal(mesDeSemana(semanaDe("2026-12-30")), "2026-12"); // 28 dic – 3 ene: el jueves es 31 dic
  assert.equal(mesDeSemana(semanaDe("2027-01-02")), "2026-12");
});

test("elegir un mes lleva a la primera semana que empieza en él", () => {
  assert.equal(primeraSemanaDelMes("2026-08").lunes, "2026-08-03"); // el 1 ago es sábado
  assert.equal(primeraSemanaDelMes("2026-07").lunes, "2026-07-06"); // el 1 jul es miércoles
  assert.equal(primeraSemanaDelMes("2026-06").lunes, "2026-06-01"); // el 1 jun ya es lunes
  assert.equal(primeraSemanaDelMes("2026-05").lunes, "2026-05-04");
  assert.equal(primeraSemanaDelMes("2025-12").lunes, "2025-12-01");
});

test("la semana a la que se llega pertenece al mes elegido (selector y semana coinciden)", () => {
  for (let m = 1; m <= 12; m++) {
    const am = `2026-${String(m).padStart(2, "0")}`;
    assert.equal(mesDeSemana(primeraSemanaDelMes(am)), am, am);
  }
});

test("retroceder semana a semana no se detiene: cruza meses y años", () => {
  let s = semanaDe("2026-08-03");
  const vistas = new Set<string>();
  for (let i = 0; i < 80; i++) {
    vistas.add(s.lunes);
    s = moverSemana(s, -1);
  }
  assert.equal(vistas.size, 80);
  // 80 semanas = 560 días antes del 3-ago-2026: 365 hasta el 3-ago-2025 y 195 más hasta el 20-ene-2025.
  assert.equal(s.lunes, "2025-01-20");
});
