import { test } from "node:test";
import assert from "node:assert/strict";
import { buscarLugar, horasPuestas, libresDesde, moverRiego, ponerRiego, quitarRiego, tramoDe, type TurnoDia } from "./riegosDia.ts";

const dia = (celdas: Record<number, string[]> = {}): TurnoDia[] =>
  Array.from({ length: 24 }, (_, orden) => ({ orden, horaInicio: `${String((8 + orden) % 24).padStart(2, "0")}:00`, bloques: celdas[orden] ?? [] }));
const sector = (c: string) => c[0];
const donde = (t: TurnoDia[] | null, c: string) => t?.filter((x) => x.bloques.includes(c)).map((x) => x.orden);

test("un riego son sus horas seguidas", () => {
  const t = dia({ 0: ["A1", "B1"], 1: ["A1"], 2: ["A2"], 5: ["A1"] });
  assert.deepEqual(tramoDe(t, "A1", 1), { desde: 0, n: 2 });
  assert.deepEqual(tramoDe(t, "A1", 5), { desde: 5, n: 1 });
  assert.deepEqual(tramoDe(t, "A1", 3), { desde: 3, n: 0 });
  assert.deepEqual(donde(quitarRiego(t, "A1", 0), "A1"), [5]);
  assert.deepEqual(horasPuestas(t), new Map([["A1", 3], ["B1", 1], ["A2", 1]]));
});

test("mover lleva todas las horas, tomado de cualquiera de ellas", () => {
  const t = dia({ 0: ["A1", "B1"], 1: ["A1"], 2: ["A1"] });
  assert.deepEqual(donde(moverRiego(t, "A1", 0, 10, sector), "A1"), [10, 11, 12]);
  assert.deepEqual(donde(moverRiego(t, "A1", 2, 10, sector), "A1"), [8, 9, 10]);
  assert.deepEqual(donde(moverRiego(t, "A1", 0, 1, sector), "A1"), [1, 2, 3]); // encima de sí mismo
  assert.deepEqual(donde(moverRiego(t, "A1", 0, 10, sector), "B1"), [0]);
});

test("mover no pisa otro bloque del sector ni se sale del día", () => {
  const t = dia({ 0: ["A1"], 1: ["A1"], 6: ["A2"], 7: ["B1"] });
  assert.equal(moverRiego(t, "A1", 0, 5, sector), null);
  assert.equal(moverRiego(t, "A1", 0, 23, sector), null);
  assert.equal(moverRiego(t, "A1", 1, 0, sector), null);
  assert.deepEqual(donde(moverRiego(t, "A1", 0, 7, sector), "A1"), [7, 8]); // B1 es de otro sector
});

test("buscar lugar: misma hora, si no el primero que no pasa del caudal, si no el primero", () => {
  const caudal = () => 50;
  assert.equal(buscarLugar(dia(), "A1", 2, "12:00", sector, caudal, 82), 4);
  const t = dia({ 0: ["B1"], 1: ["B1"], 4: ["A2"] });
  assert.equal(buscarLugar(t, "A1", 2, "12:00", sector, caudal, 82), 2);
  // Las 02:00 de un día que parte a las 08:00 son la madrugada siguiente: solo si el riego ya llega ahí.
  assert.equal(buscarLugar(dia({ 0: ["B1"] }), "A1", 2, "02:00", sector, () => 10, 82), 0);
  assert.equal(buscarLugar(dia({ 17: ["B1"] }), "A1", 2, "02:00", sector, () => 10, 82), 18);
  const lleno = dia(Object.fromEntries(Array.from({ length: 24 }, (_, i) => [i, i < 20 ? ["A2"] : ["B1"]])));
  assert.equal(buscarLugar(lleno, "A1", 2, "12:00", sector, caudal, 82), 20);
  assert.equal(buscarLugar(lleno, "A1", 5, "12:00", sector, caudal, 82), null);
});

test("poner y contar libres", () => {
  const t = ponerRiego(dia({ 3: ["A2"] }), "A1", 1, 2);
  assert.deepEqual(donde(t, "A1"), [1, 2]);
  assert.equal(libresDesde(dia({ 3: ["A2"] }), "A1", 1, sector), 2);
  assert.equal(libresDesde(dia(), "A1", 22, sector), 2);
});
