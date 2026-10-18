import { planificarRegistro, type RegistroExistente, type RegistroPrevio } from "./registro.logic";

const icc = (bloque: string, fecha: string, horas: number, esRiegoLargo = false) => ({ bloque, fecha, horas, esRiegoLargo });
const fila = (bloque: string, fecha: string, horas: number, fuente: RegistroExistente["fuente"], esRiegoLargo = false) => ({
  bloque,
  fecha,
  horas,
  fuente,
  esRiegoLargo,
});
const sinPrevios = new Map<string, RegistroPrevio>();

describe("planificarRegistro", () => {
  it("un día sin registro se crea", () => {
    const plan = planificarRegistro([icc("6001P", "2040-07-06", 2)], [], sinPrevios);
    expect(plan.crear).toEqual([icc("6001P", "2040-07-06", 2)]);
    expect([plan.actualizar, plan.restaurar, plan.borrar]).toEqual([[], [], []]);
  });

  it("el ICC reemplaza lo cargado a mano y recuerda lo que había", () => {
    const plan = planificarRegistro([icc("6001P", "2040-07-06", 7.6, true)], [fila("6001P", "2040-07-06", 8, "manual", true)], sinPrevios);
    expect(plan.actualizar).toEqual([icc("6001P", "2040-07-06", 7.6, true)]);
    expect(plan.previos.get("6001P|2040-07-06")).toEqual({ horas: 8, fuente: "manual", esRiegoLargo: true });
  });

  it("volver a cargar lo mismo no escribe nada y conserva el valor anterior", () => {
    const previos = new Map([["6001P|2040-07-06", { horas: 8, fuente: "manual" as const, esRiegoLargo: true }]]);
    const plan = planificarRegistro([icc("6001P", "2040-07-06", 7.6, true)], [fila("6001P", "2040-07-06", 7.6, "icc_pro", true)], previos);
    expect([plan.crear, plan.actualizar, plan.restaurar, plan.borrar]).toEqual([[], [], [], []]);
    expect(plan.previos.get("6001P|2040-07-06")?.horas).toBe(8);
  });

  it("si un informe posterior cambia las horas del día, se actualiza", () => {
    // El riego quedó abierto en el primer informe y cerró en el segundo.
    const plan = planificarRegistro([icc("6001P", "2040-07-06", 2.5)], [fila("6001P", "2040-07-06", 1, "icc_pro")], sinPrevios);
    expect(plan.actualizar).toEqual([icc("6001P", "2040-07-06", 2.5)]);
  });

  it("al deshacer una carga vuelve lo que había, o se borra si no había nada", () => {
    const previos = new Map([["6001P|2040-07-06", { horas: 8, fuente: "manual" as const, esRiegoLargo: true }]]);
    const plan = planificarRegistro(
      [],
      [fila("6001P", "2040-07-06", 7.6, "icc_pro", true), fila("6002P", "2040-07-06", 2, "icc_pro")],
      previos,
    );
    expect(plan.restaurar).toEqual([{ bloque: "6001P", fecha: "2040-07-06", horas: 8, fuente: "manual", esRiegoLargo: true }]);
    expect(plan.borrar).toEqual([{ bloque: "6002P", fecha: "2040-07-06" }]);
  });

  it("no toca los días a mano que el ICC no cubre", () => {
    const plan = planificarRegistro([icc("6001P", "2040-07-06", 2)], [fila("6001P", "2040-07-05", 2, "manual")], sinPrevios);
    expect(plan.crear).toHaveLength(1);
    expect([plan.actualizar, plan.restaurar, plan.borrar]).toEqual([[], [], []]);
  });
});
