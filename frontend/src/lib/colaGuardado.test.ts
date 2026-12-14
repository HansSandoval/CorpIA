import assert from "node:assert/strict";
import { test } from "node:test";
import { canonico, ColaGuardado, ordenado } from "./colaGuardado.ts";

/** Servidor de mentira con control de versión; `modo` decide qué le pasa al siguiente guardado. */
function montar() {
  const srv = { dato: "inicial", version: 1, escritos: [] as string[], modo: [] as ("red" | "sinRespuesta" | "500" | "401")[] };
  const log: string[] = [];
  const cola = new ColaGuardado<string>({
    enviar: async (_k, dato, version) => {
      await new Promise((r) => setTimeout(r, 2));
      const modo = srv.modo.shift();
      if (modo === "red") throw new TypeError("Failed to fetch");
      if (modo === "500") throw Object.assign(new Error("x"), { status: 500 });
      if (modo === "401") throw Object.assign(new Error("x"), { status: 401 });
      if (version !== String(srv.version)) throw Object.assign(new Error("conflicto"), { status: 409 });
      srv.dato = dato;
      srv.version++;
      srv.escritos.push(dato);
      if (modo === "sinRespuesta") throw new TypeError("Failed to fetch");
      return String(srv.version);
    },
    leer: async () => ({ dato: srv.dato, version: String(srv.version) }),
    igual: (a, b) => a === b,
    alGuardar: () => log.push(cola.hayPendientes() ? "ok, queda algo" : "ok"),
    alChocar: (_k, d) => log.push(`choque:${d}`),
    alFallar: () => log.push("falla"),
  });
  cola.cargada("a", "1");
  return { srv, log, cola };
}

test("varios cambios seguidos: uno a la vez, en orden, y sale el último", async () => {
  const { srv, log, cola } = montar();
  const p = ["1", "2", "3", "4"].map((d) => cola.guardar("a", d));
  assert.equal(cola.sucia("a"), true);
  await Promise.all(p);
  assert.deepEqual(srv.escritos, ["1", "4"]);
  assert.deepEqual(log, ["ok"]);
  assert.equal(cola.sucia(), false);
});

test("otro guardó antes: no se pisa, se avisa con lo del servidor y se puede seguir", async () => {
  const { srv, log, cola } = montar();
  srv.dato = "de otro";
  srv.version = 7;
  await cola.guardar("a", "mío");
  assert.deepEqual(log, ["choque:de otro"]);
  assert.equal(srv.dato, "de otro");
  assert.equal(cola.sucia(), false);
  await cola.guardar("a", "rehecho");
  assert.equal(srv.dato, "rehecho");
});

test("sin señal: queda pendiente, se conserva lo más nuevo y se guarda al reintentar", async () => {
  const { srv, log, cola } = montar();
  srv.modo = ["red", "500", "401"];
  await cola.guardar("a", "1");
  assert.equal(cola.sucia("a"), true);
  await cola.guardar("a", "2");
  await cola.reintentar();
  assert.deepEqual(log, ["falla", "falla", "falla"]);
  await cola.reintentar();
  assert.deepEqual(srv.escritos, ["2"]);
  assert.equal(cola.sucia(), false);
});

test("el guardado llegó pero se perdió la respuesta: no es un choque", async () => {
  const { srv, log, cola } = montar();
  srv.modo = ["sinRespuesta"];
  await cola.guardar("a", "1");
  await cola.guardar("a", "2");
  assert.deepEqual(srv.escritos, ["1", "2"]);
  assert.deepEqual(log, ["falla", "ok"]);
});

test("se perdió la respuesta y además otro guardó encima: sí es un choque", async () => {
  const { srv, log, cola } = montar();
  srv.modo = ["sinRespuesta"];
  await cola.guardar("a", "1");
  srv.dato = "de otro";
  srv.version++;
  await cola.reintentar();
  assert.deepEqual(log, ["falla", "choque:de otro"]);
  assert.equal(srv.dato, "de otro");
});

test("una lectura vieja o con cambios sin confirmar no reemplaza lo local", async () => {
  const { srv, cola } = montar();
  await cola.guardar("a", "1");
  assert.equal(cola.cargada("a", "1"), false);
  assert.equal(cola.cargada("a", "3"), true);
  srv.version = 3;
  const p = cola.guardar("a", "2");
  assert.equal(cola.cargada("a", "9"), false);
  await p;
  assert.equal(srv.dato, "2");
});

test("canonico: no importa el orden de las claves, los nulos ni lo vacío", () => {
  assert.equal(canonico({ b: 1, a: { x: [null, null], y: {}, z: null } }), canonico({ a: { z: null }, b: 1 }));
  assert.notEqual(canonico({ a: [null, 1] }), canonico({ a: [1, null] }));
  assert.notEqual(canonico({ a: 0 }), canonico({}));
  assert.equal(ordenado({ b: [{ d: 1, c: null }], a: 2 }), ordenado({ a: 2, b: [{ c: null, d: 1 }] }));
  assert.notEqual(ordenado({ a: null }), ordenado({}));
});

test("la primera lectura deja registrada la versión: el primer guardado ya detecta un choque", async () => {
  const { srv, log, cola } = montar();
  const mezclar = cola.leidas([{ clave: "b", dato: srv.dato, version: String(srv.version) }], () => false);
  assert.deepEqual(mezclar({}), { b: "inicial" });
  srv.dato = "de otra persona";
  srv.version++;
  await cola.guardar("b", "mío");
  assert.equal(srv.dato, "de otra persona");
  assert.deepEqual(log, ["choque:de otra persona"]);
});

test("al releer, lo que se está editando sigue en pantalla y lo demás se actualiza", () => {
  const { cola } = montar();
  const mezclar = cola.leidas(["a", "b"].map((clave) => ({ clave, dato: "nuevo", version: "2" })), (k) => k === "a");
  assert.deepEqual(mezclar({ a: "editando", b: "viejo", c: "fuera" }), { a: "editando", b: "nuevo" });
});
