import { problemasPassword } from "./politica-password";

describe("problemasPassword", () => {
  it("acepta una contraseña razonable", () => {
    expect(problemasPassword("Riego2026Seguro")).toEqual([]);
  });

  it("exige largo mínimo, minúscula, mayúscula y número", () => {
    expect(problemasPassword("Ab1").join()).toMatch(/8 caracteres/);
    expect(problemasPassword("SOLOMAYUS1").join()).toMatch(/minúscula/);
    expect(problemasPassword("solominus1").join()).toMatch(/mayúscula/);
    expect(problemasPassword("SinNumeroAqui").join()).toMatch(/número/);
  });

  it("rechaza lo que bcrypt truncaría: más de 72 bytes (no se puede entrar escribiendo solo los primeros 72)", () => {
    const justa = "Aa1" + "x".repeat(69); // 72 bytes
    expect(problemasPassword(justa)).toEqual([]);
    expect(problemasPassword(justa + "y").join()).toMatch(/72 bytes/);
    // las tildes ocupan 2 bytes: 40 'ñ' son 80 bytes aunque sean solo 43 caracteres
    expect(problemasPassword("Aa1" + "ñ".repeat(40)).join()).toMatch(/72 bytes/);
  });

  it("rechaza más de 128 caracteres y la clave conocida", () => {
    expect(problemasPassword("Aa1" + "x".repeat(130)).join()).toMatch(/128/);
    expect(problemasPassword("Corpia123").join()).toMatch(/conocida/);
  });

  it("no deja usar el correo dentro de la contraseña", () => {
    expect(problemasPassword("Hanssandoval1A", "hanssandoval@x.cl").join()).toMatch(/correo/);
  });
});
