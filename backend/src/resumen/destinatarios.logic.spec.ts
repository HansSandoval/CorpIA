import { destinatariosAjenos, dominiosPermitidos } from "./destinatarios.logic";

const usuarios = [
  { email: "ana@gmail.com", activo: true },
  { email: "ex@gmail.com", activo: false },
];

describe("destinatarios del resumen", () => {
  it("lee los dominios con coma, espacio o @", () => {
    expect(dominiosPermitidos({ RESUMEN_DOMINIOS: " @Empresa.cl, otra.cl;tercera.cl " })).toEqual(["empresa.cl", "otra.cl", "tercera.cl"]);
    expect(dominiosPermitidos({})).toEqual([]);
  });

  it("acepta usuarios activos y dominios permitidos; rechaza lo demás", () => {
    const d = ["Ana@Gmail.com", "ex@gmail.com", "jefe@empresa.cl", "x@gmail.com", "x@mala-empresa.cl", "x@empresa.cl.malo.com", "x@sub.empresa.cl"];
    expect(destinatariosAjenos(d, usuarios, ["empresa.cl"])).toEqual(["ex@gmail.com", "x@gmail.com", "x@mala-empresa.cl", "x@empresa.cl.malo.com", "x@sub.empresa.cl"]);
  });

  it("sin dominios configurados, solo usuarios de la app", () => {
    expect(destinatariosAjenos(["ana@gmail.com", "jefe@empresa.cl"], usuarios, [])).toEqual(["jefe@empresa.cl"]);
  });
});
