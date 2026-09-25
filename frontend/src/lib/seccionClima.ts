// GENERADO desde backend/src/resumen/secciones/clima.logic.ts por scripts/portar-logica-backend.cjs — no editar acá.
/**
 * Sección "Clima" del resumen ejecutivo — puro: ETo medida vs. histórica y
 * lluvia de la semana. Es informativa (explica la demanda de agua), no mide
 * cumplimiento. Port en `frontend/src/lib/seccionClima.ts` (modo mock).
 */
import type { SeccionResumen } from "@/api/types";
import { fechaCorta, num, pctSigno } from "./formatoResumen";

export interface EntradaSeccionClima {
  dias: string[]; // 7 ISO
  etoTeorica: (number | null)[];
  etoReal: (number | null)[];
  lluvia: (number | null)[];
}

const suma = (xs: (number | null)[]) => xs.reduce<number>((a, x) => a + (x ?? 0), 0);

export function construirSeccionClima(e: EntradaSeccionClima): SeccionResumen {
  const conDato = e.etoReal.map((x) => x != null);
  const diasConDato = conDato.filter(Boolean).length;
  const etoReal = suma(e.etoReal);
  // Comparación justa: la teórica solo de los días que tienen dato real.
  const etoTeoricaComparable = suma(e.etoTeorica.map((x, i) => (conDato[i] ? x : null)));
  const etoTeoricaSemana = suma(e.etoTeorica);
  const difPct = diasConDato && etoTeoricaComparable > 0 ? ((etoReal - etoTeoricaComparable) / etoTeoricaComparable) * 100 : null;
  const lluvia = suma(e.lluvia);
  const diasLluvia = e.lluvia.filter((x) => (x ?? 0) >= 1).length;

  const titular = diasConDato
    ? `ETo medida ${num(etoReal, 1)} mm en ${diasConDato} días (${pctSigno(difPct, 0)} vs. histórico)` +
      (lluvia >= 1 ? ` · lluvia ${num(lluvia, 1)} mm` : " · sin lluvia")
    : `Sin datos de la estación para la semana · ETo histórica estimada ${num(etoTeoricaSemana, 1)} mm`;

  return {
    id: "clima",
    titulo: "Clima y demanda",
    semaforo: diasConDato ? "ok" : "sin_datos",
    titular,
    kpis: [
      {
        etiqueta: "ETo medida",
        valor: diasConDato ? num(etoReal, 1) : "—",
        unidad: "mm",
        detalle: diasConDato ? `${diasConDato} de 7 días con dato` : "estación sin datos",
        tono: "neutro",
      },
      {
        etiqueta: "ETo histórica",
        valor: num(etoTeoricaSemana, 1),
        unidad: "mm",
        detalle: difPct == null ? "promedio de años de referencia" : `medida ${pctSigno(difPct, 0)} vs. histórico`,
        tono: difPct != null && Math.abs(difPct) > 15 ? "atencion" : "neutro",
      },
      {
        etiqueta: "Lluvia",
        valor: num(lluvia, 1),
        unidad: "mm",
        detalle: diasLluvia ? `${diasLluvia} ${diasLluvia === 1 ? "día" : "días"} con lluvia` : "sin lluvia",
        tono: "neutro",
      },
    ],
    alertas:
      difPct != null && difPct > 15
        ? [`Demanda sobre lo histórico (${pctSigno(difPct, 0)}): revisar si el plan de la próxima semana alcanza.`]
        : [],
    series: [
      {
        titulo: "ETo diaria",
        nombre: "Medida",
        unidad: "mm",
        etiquetas: e.dias.map(fechaCorta),
        valores: e.etoReal,
        comparar: { nombre: "Histórica", valores: e.etoTeorica },
      },
    ],
    tablas: [],
  };
}
