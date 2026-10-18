import { BadRequestException } from "@nestjs/common";
import { EntradaSeguraPipe, motivoEntradaInsegura, PROFUNDIDAD_MAXIMA } from "./entrada-segura.pipe";

describe("EntradaSeguraPipe", () => {
  const pipe = new EntradaSeguraPipe();

  it("deja pasar datos normales, con tildes, emojis y estructuras reales", () => {
    const v = { nombre: "Ñandú 🔥 café", horas: { A1: [1, null, 2.5, 0, 0, 0, 0] }, anotaciones: { "A1|2026-09-07": { color: null, nota: "ok\nlínea 2\t" } } };
    expect(pipe.transform(v)).toBe(v);
    expect(pipe.transform("texto")).toBe("texto");
    expect(pipe.transform(null)).toBeNull();
    expect(pipe.transform(12)).toBe(12);
  });

  it.each([
    ["NUL en un valor", { a: "x\u0000y" }],
    ["NUL en una clave", { "a\u0000": 1 }],
    ["NUL dentro de un array anidado", { a: [[["\u0000"]]] }],
    ["sustituto alto suelto", { a: "\ud800" }],
    ["sustituto bajo suelto", { a: "\udc00x" }],
    ["NUL como texto directo (query/param)", "a\u0000"],
  ])("rechaza %s", (_n, v) => {
    expect(() => pipe.transform(v)).toThrow(BadRequestException);
  });

  it("acepta un par sustituto válido (emoji) y rechaza el desparejado en medio de otros", () => {
    expect(motivoEntradaInsegura("😀")).toBeNull();
    expect(motivoEntradaInsegura("a😀b\ud83d")).not.toBeNull();
  });

  it("rechaza anidamiento excesivo sin desbordar la pila (5000 y 100.000 niveles)", () => {
    expect(motivoEntradaInsegura(JSON.parse("[".repeat(5000) + "]".repeat(5000)))).toMatch(/anidado/);
    let hondo: unknown[] = [];
    for (let i = 0; i < 100_000; i++) hondo = [hondo];
    expect(motivoEntradaInsegura(hondo)).toMatch(/anidado/);
  });

  it("el límite de profundidad permite exactamente PROFUNDIDAD_MAXIMA niveles", () => {
    let ok: unknown = 1;
    for (let i = 0; i < PROFUNDIDAD_MAXIMA; i++) ok = [ok];
    expect(motivoEntradaInsegura(ok)).toBeNull();
    expect(motivoEntradaInsegura([ok])).toMatch(/anidado/);
  });
});
