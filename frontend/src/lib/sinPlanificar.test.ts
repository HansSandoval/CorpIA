import { test } from "node:test";
import assert from "node:assert/strict";
import { regoSinPlan, sinPlanificarDe } from "./sinPlanificar.ts";
import type { ComparacionCelda, EstadoCumplimiento, ResumenBloqueComparacion } from "../api/types.ts";

const FECHAS = ["2040-07-02", "2040-07-03", "2040-07-04", "2040-07-05", "2040-07-06", "2040-07-07", "2040-07-08"];

/** Una semana de un bloque: cada día es [planificado, regado]. Los estados siguen la regla de `compararRiego`. */
function semana(dias: [number | null, number][], estadoBloque: EstadoCumplimiento = "ok"): ResumenBloqueComparacion {
  const celdas: ComparacionCelda[] = dias.map(([plan, regado], i) => {
    const estado: EstadoCumplimiento =
      plan == null || plan <= 0 ? "sin_plan" : regado <= 0 ? "no_regado" : Math.abs(regado - plan) / plan <= 0.06 ? "ok" : regado < plan ? "bajo" : "sobre";
    return { bloqueId: "6254O", fecha: FECHAS[i], planificado: plan ?? 0, regado, fuente: regado > 0 ? "icc_pro" : null, estado };
  });
  const sinPlan = celdas.filter((c) => c.estado === "sin_plan").reduce((a, c) => a + c.regado, 0);
  const total = celdas.reduce((a, c) => a + c.regado, 0);
  return {
    bloqueId: "6254O",
    dias: celdas,
    planificadoTotal: celdas.reduce((a, c) => a + c.planificado, 0),
    regadoTotal: total,
    estado: estadoBloque,
    planEvaluado: 0,
    regadoEvaluado: 0,
    desviacionPct: null,
    regadoFueraDePlan: sinPlan,
  };
}

const vacio: [number | null, number] = [null, 0];

test("un día regado sin plan se separa de los días con plan", () => {
  // Plan el viernes (8 h) y regó el viernes (8 h) + el martes (2 h) y el jueves (3,5 h) sin plan.
  const b = semana([[null, 2], vacio, [null, 3.5], vacio, [8, 8], vacio, vacio]);
  assert.deepEqual(b.dias.filter(regoSinPlan).map((d) => d.fecha), ["2040-07-02", "2040-07-04"]);
  assert.deepEqual(sinPlanificarDe(b), { hay: true, regadoConPlan: 8, regadoSinPlan: 5.5 });
});

test("un bloque que solo regó fuera de plan: nada con plan, todo en «sin planificar»", () => {
  const b = semana([vacio, vacio, vacio, vacio, [null, 8], vacio, vacio], "sin_plan");
  assert.deepEqual(sinPlanificarDe(b), { hay: true, regadoConPlan: 0, regadoSinPlan: 8 });
});

test("sin riego fuera de plan no hay fila extra", () => {
  const b = semana([vacio, vacio, vacio, vacio, [8, 7.63], vacio, vacio]);
  assert.deepEqual(sinPlanificarDe(b), { hay: false, regadoConPlan: 7.6, regadoSinPlan: 0 });
  assert.deepEqual(sinPlanificarDe(undefined), { hay: false, regadoConPlan: 0, regadoSinPlan: 0 });
});

test("un día planificado que no se regó no cuenta como regado sin plan", () => {
  const b = semana([vacio, vacio, vacio, vacio, [2, 0], vacio, vacio], "no_regado");
  assert.equal(sinPlanificarDe(b).hay, false);
  assert.equal(regoSinPlan(b.dias[4]), false);
});

test("sin plan y sin riego es un día vacío, no una fila", () => {
  const b = semana([vacio, vacio, vacio, vacio, vacio, vacio, vacio], "sin_plan");
  assert.equal(sinPlanificarDe(b).hay, false);
});
