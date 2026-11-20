import { esUuid, riegoIccDe, temporadaDe } from "./fertilizacion.logic";

describe("temporadaDe", () => {
  it("va de septiembre a abril, cruzando el año", () => {
    expect(temporadaDe("2026-11")).toEqual({
      anioInicio: 2026,
      etiqueta: "2026-2027",
      meses: ["2026-09", "2026-10", "2026-11", "2026-12", "2027-01", "2027-02", "2027-03", "2027-04"],
    });
    expect(temporadaDe("2027-03").anioInicio).toBe(2026);
    expect(temporadaDe("2026-09").anioInicio).toBe(2026);
  });
});

describe("riegoIccDe", () => {
  const regados = new Set(["6001P|2026-10-28", "7501O|2026-09-30"]);
  const cobertura = { desde: "2026-09-15", hasta: "2026-10-30" };

  it("acepta el mismo día y uno antes o después (el ICC carga la noche al día siguiente)", () => {
    expect(riegoIccDe("6001P", "2026-10-28", regados, cobertura)).toBe(true);
    expect(riegoIccDe("6001P", "2026-10-29", regados, cobertura)).toBe(true);
    expect(riegoIccDe("6001P", "2026-10-27", regados, cobertura)).toBe(true);
    expect(riegoIccDe("6001P", "2026-10-25", regados, cobertura)).toBe(false);
  });

  it("fuera de lo que cubren los informes, o sin fecha, no se sabe", () => {
    expect(riegoIccDe("6001P", "2026-09-08", regados, cobertura)).toBeNull();
    expect(riegoIccDe("6001P", null, regados, cobertura)).toBeNull();
    expect(riegoIccDe("6001P", "2026-10-28", regados, null)).toBeNull();
  });
});

it("distingue los ids de la base de los provisorios de la pantalla", () => {
  expect(esUuid("3f1e2d4c-1a2b-4c3d-9e8f-0123456789ab")).toBe(true);
  expect(esUuid("p-lq3x9")).toBe(false);
});
