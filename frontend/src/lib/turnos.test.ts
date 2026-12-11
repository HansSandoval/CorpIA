import { test } from "node:test";
import assert from "node:assert/strict";
import type { TurnosDatos, TurnosPersona, TurnosRiegoDia } from "../api/types.ts";
import { FESTIVOS_2026, REGLAS_INICIALES, aMin, calcularTurnos, riegoDesdeHoras, semanaIso, sumar } from "./turnos.ts";

const persona = (id: string, extra: Partial<TurnosPersona> = {}): TurnosPersona => ({
  id,
  nombre: id,
  rotacion: true,
  desde: null,
  hasta: null,
  afp: 0.1816,
  movTurno: 2000,
  movTurnoFijo: 0,
  movHelada: 0,
  ausencias: [],
  ...extra,
});

const datos = (extra: Partial<TurnosDatos> = {}): TurnosDatos => ({
  personas: [persona("ana"), persona("beto"), persona("caro"), persona("dani")],
  reglas: [REGLAS_INICIALES],
  festivos: FESTIVOS_2026,
  riego: {},
  turnos: {},
  celdas: {},
  pago: {},
  cambios: [],
  ...extra,
});

/** Riego de un día calendario dado como "HH:MM-HH:MM" ("00:00" al final = medianoche). */
const riego = (dias: Record<string, string>): TurnosRiegoDia[] =>
  Object.entries(dias).map(([fecha, r]) => {
    const [a, z] = r.split("-");
    const t = riegoDesdeHoras(a, z)!;
    return { fecha, tramos: [[t.inicio, t.fin]], origen: "programa" as const };
  });

const dia = (r: ReturnType<typeof calcularTurnos>, f: string) => r.diaDe[f];
const fila = (r: ReturnType<typeof calcularTurnos>, id: string) => r.filas.find((f) => f.persona.id === id)!;

test("martes corto: basta la jornada, sin turnos", () => {
  const r = calcularTurnos("2026-12", datos(), riego({ "2026-12-01": "08:30-15:00" }));
  assert.deepEqual(dia(r, "2026-12-01").requerido, { noche: false, dia: false, tarde: false });
});

test("martes hasta las 21:00: jornada + tarde de $5.500", () => {
  const r = calcularTurnos("2026-12", datos(), riego({ "2026-12-01": "08:30-21:00" }));
  const d = dia(r, "2026-12-01");
  assert.deepEqual(d.requerido, { noche: false, dia: false, tarde: true });
  const c = fila(r, d.asignado.tarde[0]).celdas["2026-12-01"];
  assert.equal(c.c55, 10);
  assert.equal(c.c12, null);
});

test("tolerancia de 20 min: el riego que sigue hasta 20 min después de la jornada no pide tarde", () => {
  const r = calcularTurnos("2026-12", datos(), riego({ "2026-12-01": "08:30-17:35", "2026-12-04": "08:30-17:05", "2026-12-02": "08:30-17:45" }));
  assert.equal(dia(r, "2026-12-01").requerido.tarde, false);
  assert.equal(dia(r, "2026-12-04").requerido.tarde, false); // viernes termina 16:45
  const mie = dia(r, "2026-12-02");
  assert.equal(mie.requerido.tarde, true);
  assert.ok(mie.avisos.some((a) => a.includes("17:35")), mie.avisos.join(" | "));
});

test("martes hasta las 23:00: la tarde se queda 1 h extra, solo sugerida (no se suma)", () => {
  const r = calcularTurnos("2026-12", datos(), riego({ "2026-12-01": "08:30-23:00" }));
  const d = dia(r, "2026-12-01");
  assert.equal(d.heTarde, 1);
  assert.equal(d.requerido.noche, false);
  const c = fila(r, d.asignado.tarde[0]).celdas["2026-12-01"];
  assert.equal(c.he, null);
  assert.ok(c.heSugerida >= 1);
  assert.equal(r.pago.find((p) => p.persona.id === d.asignado.tarde[0])!.v.CT, 0);
});

test("hasta las 22:15 entra en la tolerancia: sin horas extra", () => {
  const r = calcularTurnos("2026-12", datos(), riego({ "2026-12-01": "08:30-22:15" }));
  assert.equal(dia(r, "2026-12-01").heTarde, 0);
});

test("la noche va en el día que parte: riego del miércoles desde las 05:00 → noche del martes", () => {
  const r = calcularTurnos("2026-12", datos(), riego({ "2026-12-02": "05:00-15:00" }));
  const mar = dia(r, "2026-12-01");
  assert.equal(mar.requerido.noche, true);
  const quien = mar.asignado.noche[0];
  assert.equal(fila(r, quien).celdas["2026-12-01"].actividad, "noche");
  assert.equal(fila(r, quien).celdas["2026-12-01"].c12, 10);
  // Termina el miércoles a las 08:00: ese día descansa.
  assert.equal(fila(r, quien).celdas["2026-12-02"].actividad, "descanso");
  assert.equal(dia(r, "2026-12-02").requerido.noche, false);
});

test("el riego normal parte a las 08:00 con la jornada: sin noche; antes de las 07:40 sí, y avisa", () => {
  for (const desde of ["08:00", "07:40"]) {
    const a = calcularTurnos("2026-12", datos(), riego({ "2026-12-02": `${desde}-15:00` }));
    assert.equal(dia(a, "2026-12-01").requerido.noche, false, desde);
  }
  const b = calcularTurnos("2026-12", datos(), riego({ "2026-12-02": "07:30-15:00" }));
  const mar = dia(b, "2026-12-01");
  assert.equal(mar.requerido.noche, true);
  assert.ok(mar.avisos.some((x) => x.includes("07:40")), mar.avisos.join(" | "));
});

test("si la noche va igual, ella cubre desde las 22:00 y la tarde no tiene horas extra", () => {
  const r = calcularTurnos("2026-12", datos(), riego({ "2026-12-01": "08:30-23:00", "2026-12-02": "06:00-12:00" }));
  const mar = dia(r, "2026-12-01");
  assert.equal(mar.requerido.noche, true);
  assert.equal(mar.requerido.tarde, true);
  assert.equal(mar.heTarde, 0);
});

test("domingo de 13:00 a 21:30: solo tarde, de $12.000", () => {
  const r = calcularTurnos("2026-12", datos(), riego({ "2026-12-06": "13:00-21:30" }));
  const d = dia(r, "2026-12-06");
  assert.deepEqual(d.requerido, { noche: false, dia: false, tarde: true });
  assert.equal(fila(r, d.asignado.tarde[0]).celdas["2026-12-06"].c12, 10);
});

test("sábado desde las 06:00: noche del viernes + turno día", () => {
  const r = calcularTurnos("2026-12", datos(), riego({ "2026-12-05": "06:00-15:00" }));
  assert.equal(dia(r, "2026-12-04").requerido.noche, true);
  assert.equal(dia(r, "2026-12-05").requerido.dia, true);
  assert.notEqual(dia(r, "2026-12-04").asignado.noche[0], dia(r, "2026-12-05").asignado.dia[0]);
});

test("festivo martes de 08:30 a 20:00: turno día + tarde, ambos de $12.000", () => {
  const r = calcularTurnos("2026-12", datos(), riego({ "2026-12-08": "08:30-20:00" }));
  const d = dia(r, "2026-12-08");
  assert.equal(d.tipo, "festivo");
  assert.equal(fila(r, d.asignado.dia[0]).celdas["2026-12-08"].c12, 8.5);
  assert.equal(fila(r, d.asignado.tarde[0]).celdas["2026-12-08"].c12, 10);
});

test("descanso mínimo: quien hace la noche no hace la tarde del día siguiente", () => {
  const r = calcularTurnos("2026-12", datos(), riego({ "2026-12-02": "05:00-21:00" }));
  assert.notEqual(dia(r, "2026-12-01").asignado.noche[0], dia(r, "2026-12-02").asignado.tarde[0]);
});

test("reparte parejo: la plata en bonos del mes queda balanceada", () => {
  const dias: Record<string, string> = {};
  for (let d = 1; d <= 31; d++) dias[`2026-12-${String(d).padStart(2, "0")}`] = "08:30-21:00";
  const r = calcularTurnos("2026-12", datos(), riego(dias));
  const bonos = r.pago.map((p) => p.v.CX);
  assert.ok(Math.max(...bonos) - Math.min(...bonos) <= 12000, `bonos ${bonos.join(", ")}`);
});

test("noches: tandas de hasta 3 seguidas, parejas y no más de 2 semanas seguidas", () => {
  const dias: Record<string, string> = {};
  for (let d = 1; d <= 31; d++) dias[`2026-12-${String(d).padStart(2, "0")}`] = "05:00-15:00";
  const r = calcularTurnos("2026-12", datos(), riego(dias));
  const noches = new Map<string, string[]>();
  for (const d of Object.values(r.diaDe)) for (const id of d.asignado.noche) noches.set(id, [...(noches.get(id) ?? []), d.fecha]);
  for (const [id, fs] of noches) {
    let seguidas = 1;
    for (let i = 1; i < fs.length; i++) {
      seguidas = fs[i] === sumar(fs[i - 1], 1) ? seguidas + 1 : 1;
      assert.ok(seguidas <= 3, `${id}: ${fs.join(", ")}`);
    }
    const semanas = [...new Set(fs.map((f) => semanaIso(f)))].sort((a, b) => a - b);
    let corrida = 1;
    for (let i = 1; i < semanas.length; i++) {
      corrida = semanas[i] === semanas[i - 1] + 1 ? corrida + 1 : 1;
      assert.ok(corrida <= 2, `${id}: semanas ${semanas.join(", ")}`);
    }
  }
  const delMes = [...noches.values()].map((fs) => fs.filter((f) => f.startsWith("2026-12")).length);
  assert.ok(Math.max(...delMes) - Math.min(...delMes) <= 3, `noches ${delMes.join(", ")}`);
});

test("domingos libres: la noche del sábado cuenta como domingo trabajado", () => {
  const dias: Record<string, string> = {};
  for (const d of ["06", "13", "20", "27"]) dias[`2026-12-${d}`] = "05:00-21:00";
  const r = calcularTurnos("2026-12", datos(), riego(dias));
  const cuenta = new Map<string, number>();
  for (const d of ["06", "13", "20", "27"]) {
    const dom = dia(r, `2026-12-${d}`);
    const sab = dia(r, sumar(`2026-12-${d}`, -1));
    const ids = new Set([...dom.asignado.dia, ...dom.asignado.tarde, ...dom.asignado.noche, ...sab.asignado.noche]);
    for (const id of ids) cuenta.set(id, (cuenta.get(id) ?? 0) + 1);
  }
  for (const [id, n] of cuenta) assert.ok(n <= 2, `${id}: ${n} domingos`);
});

test("nadie trabaja los 7 días de la semana", () => {
  const d = datos({ personas: [persona("ana")] });
  const r = calcularTurnos("2026-12", d, riego({ "2026-12-19": "08:30-15:00", "2026-12-20": "08:30-15:00" }));
  assert.deepEqual(dia(r, "2026-12-19").asignado.dia, ["ana"]);
  assert.deepEqual(dia(r, "2026-12-20").asignado.dia, []);
  assert.ok(dia(r, "2026-12-20").avisos.some((a) => a.includes("Nadie cumple")));
});

test("horas extra semanales: solo sugeridas sobre la base de 42 h", () => {
  const d = datos({ personas: [persona("ana")] });
  const r = calcularTurnos("2026-12", d, riego({ "2026-12-12": "08:30-15:00" }));
  const c = fila(r, "ana").celdas["2026-12-12"];
  assert.equal(c.actividad, "dia");
  assert.equal(c.he, null);
  const semana = fila(r, "ana").semanas.find((s) => s.lunes === "2026-12-07")!;
  // martes 8 es festivo: la base baja 8,5 h y no hay jornada ese día.
  assert.equal(semana.base, 42 - 8.5);
  assert.equal(semana.horas, 3 * 8.5 + 8 + 8.5);
  assert.equal(c.heSugerida, 0); // la de la semana no se carga a un día
  assert.equal(semana.extra, semana.horas - semana.base);
  assert.equal(r.pago[0].v.CT, 0);
});

test("lo puesto a mano manda (turno, horas extra y pago) y avisa si rompe el descanso", () => {
  const d = datos({
    turnos: { "2026-12-01": { noche: ["dani"] }, "2026-12-02": { tarde: ["dani"] } },
    celdas: { "ana|2026-12-03": { he: 3 } },
    pago: { "2026-12": { ana: { DF: 2, DN: "bono cosecha", DJ: 50000 } } },
  });
  const r = calcularTurnos("2026-12", d, riego({ "2026-12-02": "08:30-21:00" }));
  assert.deepEqual(dia(r, "2026-12-01").asignado.noche, ["dani"]);
  assert.deepEqual(dia(r, "2026-12-02").asignado.tarde, ["dani"]);
  assert.ok(dia(r, "2026-12-02").avisos.some((a) => a.includes("descanso")), dia(r, "2026-12-02").avisos.join(" | "));
  assert.equal(fila(r, "ana").celdas["2026-12-03"].he, 3);
  const ana = r.pago.find((p) => p.persona.id === "ana")!;
  assert.equal(ana.v.CT, 3);
  assert.equal(ana.v.DN, "bono cosecha");
  assert.equal(ana.v.DM, 50000 * 1.1816);
});

test("a mano: avisa cuando alguien se pasa de los domingos del mes", () => {
  const turnos: TurnosDatos["turnos"] = {};
  for (const d of ["06", "13", "20"]) turnos[`2026-12-${d}`] = { dia: ["ana"] };
  const r = calcularTurnos("2026-12", datos({ turnos }), []);
  assert.ok(dia(r, "2026-12-20").avisos.some((a) => a.includes("domingos")), dia(r, "2026-12-20").avisos.join(" | "));
});

test("semana entregada: queda como se entregó aunque cambie el riego", () => {
  const d = datos({ publicado: { "2026-12-01": { noche: [], dia: [], tarde: ["beto"] } } });
  const r = calcularTurnos("2026-12", d, riego({ "2026-12-01": "08:30-15:00", "2026-12-02": "05:00-15:00" }));
  const mar = dia(r, "2026-12-01");
  assert.equal(mar.entregado, true);
  assert.deepEqual(mar.asignado.tarde, ["beto"]);
  // La noche ahora hace falta, pero no se cambia sola: queda sin cubrir.
  assert.equal(mar.requerido.noche, true);
  assert.deepEqual(mar.asignado.noche, []);
});

test("pago: colación $2.500 por turno, movilización con monto fijo, imposiciones", () => {
  const d = datos({ personas: [persona("ana", { movTurno: 3500, movTurnoFijo: 15000, afp: 0.1758 })] });
  const r = calcularTurnos("2026-12", d, riego({ "2026-12-01": "08:30-21:00", "2026-12-05": "08:30-15:00" }));
  const v = r.pago[0].v;
  assert.equal(v.CO, 1); // sábado
  assert.equal(v.CP, 1); // tarde del martes
  assert.equal(v.CX, 12000 + 5500);
  assert.equal(v.CZ, 17500 * 0.1758);
  assert.equal(v.DC, 2 * 2500);
  assert.equal(v.DE, 2 * 3500 + 15000);
});

test("riegoDesdeHoras: día calendario, «00:00» al final es medianoche", () => {
  assert.deepEqual(riegoDesdeHoras("05:00", "21:00"), { inicio: 300, fin: aMin("21:00") });
  assert.deepEqual(riegoDesdeHoras("08:30", "00:00"), { inicio: 510, fin: 1440 });
  assert.equal(riegoDesdeHoras("23:00", "02:00"), null);
});

test("semanaIso: el lunes 21 de septiembre de 2026 es la semana 39", () => {
  assert.equal(semanaIso("2026-09-21"), 39);
  assert.equal(semanaIso("2026-12-31"), 53);
});

test("después de una noche el día libre es descanso, también en fin de semana", () => {
  // Noche del viernes 11 (riego del sábado 12 a las 05:00) y sábado sin turno día.
  const r = calcularTurnos("2026-12", datos(), riego({ "2026-12-12": "05:00-07:00" }));
  const quien = dia(r, "2026-12-11").asignado.noche[0];
  assert.ok(quien);
  assert.equal(fila(r, quien).celdas["2026-12-12"].actividad, "descanso");
});

test("a mano: avisa el turno que el riego no pide y el turno que queda sin nadie", () => {
  const r = calcularTurnos(
    "2026-12",
    datos({ turnos: { "2026-12-06": { dia: ["ana"] }, "2026-12-01": { tarde: [] } } }),
    riego({ "2026-12-01": "08:30-21:00" }),
  );
  assert.ok(dia(r, "2026-12-06").avisos.some((a) => a.includes("sin que el riego lo pida")));
  assert.ok(dia(r, "2026-12-01").avisos.some((a) => a.startsWith("Falta tarde")));
});

test("aviso de domingos: uno solo por mes", () => {
  const turnos: TurnosDatos["turnos"] = {};
  for (const d of ["06", "13", "20", "27"]) turnos[`2026-12-${d}`] = { dia: ["ana"] };
  const r = calcularTurnos("2026-12", datos({ turnos }), []);
  const n = r.dias.flatMap((d) => d.avisos).filter((a) => a.includes("domingos de diciembre")).length;
  assert.equal(n, 1);
});

test("un cambio a mano no reordena el resto: se respeta la propuesta anterior", () => {
  const rg = riego({ "2026-12-01": "08:30-21:00", "2026-12-03": "08:30-21:00", "2026-12-09": "08:30-21:00", "2026-12-15": "08:30-21:00" });
  const antes = calcularTurnos("2026-12", datos(), rg);
  const propuesta: TurnosDatos["propuesta"] = {};
  for (const [f, d] of Object.entries(antes.diaDe)) if (d.asignado.tarde.length) propuesta[f] = { tarde: d.asignado.tarde };
  const otro = ["ana", "beto", "caro", "dani"].find((id) => id !== antes.diaDe["2026-12-01"].asignado.tarde[0])!;
  const despues = calcularTurnos("2026-12", datos({ turnos: { "2026-12-01": { tarde: [otro] } }, propuesta }), rg);
  for (const f of ["2026-12-03", "2026-12-09", "2026-12-15"]) assert.deepEqual(despues.diaDe[f].asignado.tarde, antes.diaDe[f].asignado.tarde, f);
});

test("el reparto queda parejo a fin de mes: los bonos no se separan en más de un turno completo", () => {
  // Tres meses de riego pesado y variado (noches, tardes con horas extra y fines de semana).
  const dias: TurnosRiegoDia[] = [];
  for (let i = 0, f = "2026-09-01"; i < 130; i++, f = sumar(f, 1)) {
    const k = i % 3;
    dias.push({ fecha: f, origen: "programa", tramos: [k === 0 ? [240, 1200] : k === 1 ? [480, 1140] : [480, 1380]] });
  }
  const r = calcularTurnos("2026-12", datos({ personas: ["ana", "beto", "caro", "dani", "eli"].map((n) => persona(n)) }), dias);
  const bonos = r.pago.map((p) => p.v.CX);
  assert.ok(Math.max(...bonos) - Math.min(...bonos) <= REGLAS_INICIALES.bonoCompleto, bonos.join(" / "));
});

test("con vacaciones, los bonos quedan parejos en proporción a los días disponibles", () => {
  // Riego pesado entre semana (tarde con horas extra) y corto el fin de semana.
  const dias: TurnosRiegoDia[] = [];
  for (let i = 0, f = "2026-09-01"; i < 100; i++, f = sumar(f, 1)) {
    const finde = new Date(`${f}T00:00:00Z`).getUTCDay() % 6 === 0;
    dias.push({ fecha: f, origen: "programa", tramos: [[480, finde ? 900 : 1260]] });
  }
  const personas = ["ana", "beto", "caro", "dani", "eli"].map((n) =>
    persona(n, n === "eli" ? { ausencias: [{ desde: "2026-11-09", hasta: "2026-11-22", motivo: "vacaciones" }] } : {}),
  );
  const r = calcularTurnos("2026-11", datos({ personas }), dias);
  const disp = (id: string) => (id === "eli" ? 30 - 14 : 30);
  const total = r.pago.reduce((a, p) => a + p.v.CX, 0);
  const totalDisp = r.pago.reduce((a, p) => a + disp(p.persona.id), 0);
  const desvio = r.pago.map((p) => p.v.CX - (total / totalDisp) * disp(p.persona.id));
  assert.ok(Math.max(...desvio) - Math.min(...desvio) <= REGLAS_INICIALES.bonoCompleto, r.pago.map((p) => `${p.persona.id} ${p.v.CX}`).join(" / "));
});
