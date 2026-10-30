/**
 * Sección "Control heladas" del resumen ejecutivo — pura. Los programas de heladas se
 * activan solos (el ICC los arranca con la temperatura): no son riego de un bloque ni
 * entran a la planificación, pero sí se cuentan: cuántas veces actuaron y cuántas horas.
 * Es informativa; solo pide atención si una activación quedó abierta (sin finalizo).
 */
import type { ActivacionHelada, SeccionResumen } from "../../contracts";
import { fechaCorta, num } from "../formato";

export interface EntradaSeccionHeladas {
  dias: string[]; // 7 ISO, lunes a domingo
  activaciones: ActivacionHelada[];
}

const hora = (ts: string | null) => (ts ? ts.slice(11, 16) : "—");
const abierta = (a: ActivacionHelada) => a.cierre !== "cerrado";

export function construirSeccionHeladas(e: EntradaSeccionHeladas): SeccionResumen {
  const acts = e.activaciones;
  const horas = acts.reduce((t, a) => t + (a.horas ?? 0), 0);
  const noches = new Set(acts.map((a) => a.jornada).filter((j): j is string => j != null)).size;
  const sinCerrar = acts.filter(abierta);
  const programas = new Set(acts.map((a) => a.programa)).size;

  const porDia = e.dias.map((d) => {
    const delDia = acts.filter((a) => a.jornada === d);
    return Math.round(delDia.reduce((t, a) => t + (a.horas ?? 0), 0) * 100) / 100;
  });

  return {
    id: "heladas",
    titulo: "Control heladas",
    semaforo: sinCerrar.length ? "atencion" : "ok",
    titular: acts.length
      ? `${acts.length} ${acts.length === 1 ? "activación" : "activaciones"} en ${noches} ${noches === 1 ? "día" : "días"} · ${num(horas, 1)} h de control`
      : "Sin activaciones del control de heladas esta semana",
    kpis: [
      { etiqueta: "Activaciones", valor: num(acts.length), detalle: programas ? `${programas} ${programas === 1 ? "programa" : "programas"}` : "se activan solas", tono: "neutro" },
      { etiqueta: "Horas de control", valor: acts.length ? num(horas, 1) : "—", unidad: "h", tono: "neutro" },
      { etiqueta: "Días con helada", valor: num(noches), tono: "neutro" },
    ],
    alertas: sinCerrar.map(
      (a) => `${a.programa}: ${fechaCorta(a.jornada ?? e.dias[0])} ${hora(a.inicio)} quedó sin ${a.cierre === "sin_cierre" ? "cierre" : "inicio"} en el informe — revisar que el equipo haya parado.`,
    ),
    series: acts.length
      ? [{ titulo: "Horas de control por día", unidad: "h", etiquetas: e.dias.map(fechaCorta), valores: porDia }]
      : [],
    tablas: acts.length
      ? [
          {
            titulo: "Activaciones",
            columnas: [
              { titulo: "Día", alinear: "izq" },
              { titulo: "Programa", alinear: "izq" },
              { titulo: "Inicio" },
              { titulo: "Fin" },
              { titulo: "Horas" },
            ],
            filas: acts.map((a) => ({
              celdas: [a.jornada ? fechaCorta(a.jornada) : "—", a.programa, hora(a.inicio), hora(a.fin), a.horas == null ? "—" : num(a.horas, 1)],
              tono: abierta(a) ? ("atencion" as const) : undefined,
            })),
          },
        ]
      : [],
  };
}
