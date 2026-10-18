import { payloadValido } from "./guards";

describe("payloadValido (contenido del JWT de sesión)", () => {
  const uuid = "3f2b8a52-6c1e-4f0a-9d5b-0a1b2c3d4e5f";
  const exp = Math.floor(Date.now() / 1000) + 3600;

  it("acepta sub UUID + tv entero + exp", () => {
    expect(payloadValido({ sub: uuid, tv: 0, exp })).toBe(true);
    expect(payloadValido({ sub: uuid, tv: 7, exp })).toBe(true);
    expect(payloadValido({ sub: uuid, exp })).toBe(true); // tokens antiguos sin tv
  });

  it.each([
    ["sub objeto (inyección NoSQL)", { sub: { $ne: null }, tv: 0, exp }],
    ["sub con SQL", { sub: "' OR 1=1 --", tv: 0, exp }],
    ["sub vacío", { sub: "", tv: 0, exp }],
    ["sub numérico", { sub: 12, tv: 0, exp }],
    ["tv negativo", { sub: uuid, tv: -1, exp }],
    ["tv decimal", { sub: uuid, tv: 1.5, exp }],
    ["tv texto", { sub: uuid, tv: "1", exp }],
    ["sin exp", { sub: uuid, tv: 0 }],
    ["exp texto", { sub: uuid, tv: 0, exp: "9999999999" }],
    ["null", null],
    ["texto", "abc"],
  ])("rechaza %s", (_n, p) => {
    expect(payloadValido(p)).toBe(false);
  });
});
