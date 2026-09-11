/**
 * Motor de la programación diaria — puro. Reparte los bloques pendientes de
 * cada sector entre los 24 turnos FIJOS del día (`TURNOS_FIJOS` — siempre los
 * mismos, en ese orden; el automático no los inventa, solo decide qué
 * bloque va en cada uno). El caudal simultáneo de cada turno (suma de L/s de
 * los bloques que abren ahí, a lo más uno por sector) queda lo más cerca
 * posible de la ventana [CAUDAL_MIN_LS, CAUDAL_MAX_LS] sin pasarse.
 * Heurística first-fit-decreasing: en cada turno, toma el primer bloque
 * pendiente de cada sector, los ordena de mayor a menor caudal, y los va
 * sumando mientras no se pase de la meta.
 *
 * Los turnos se llenan en orden de **prioridad horaria**, no en el orden de
 * `TURNOS_FIJOS`: primero el horario conveniente [VENTANA_INICIO,
 * VENTANA_FIN] (personal en planta), después la tarde hasta HORA_TARDE_FIN
 * como segunda opción, y recién al final la noche — solo si no alcanzó en
 * las dos anteriores. Como cada turno alcanza para casi todos los sectores
 * a la vez, en la práctica la noche solo se usa cuando un sector tiene más
 * bloques pendientes ese día que turnos en las franjas mejores.
 *
 * Port de `backend/src/programa-diario/programa-diario.logic.ts` — misma
 * lógica, duplicación deliberada (como `plan-auto.logic.ts` / `planAuto.ts`).
 */
import { CAUDAL_MAX_LS, CAUDAL_MIN_LS, HORA_TARDE_FIN, TURNOS_FIJOS, VENTANA_FIN, VENTANA_INICIO } from "@/api";

export interface TurnoGenerado {
  orden: number;
  bloques: string[];
}

export interface ResultadoAuto {
  turnos: TurnoGenerado[];
  avisos: string[];
}

/** Órdenes de TURNOS_FIJOS agrupados por prioridad: conveniente, tarde, noche. */
function ordenPorPrioridad(): number[] {
  const conveniente: number[] = [];
  const tarde: number[] = [];
  const noche: number[] = [];
  TURNOS_FIJOS.forEach((hora, orden) => {
    if (hora >= VENTANA_INICIO && hora <= VENTANA_FIN) conveniente.push(orden);
    else if (hora > VENTANA_FIN && hora <= HORA_TARDE_FIN) tarde.push(orden);
    else noche.push(orden);
  });
  return [...conveniente, ...tarde, ...noche];
}

export function generarProgramaDiario(
  bloquesPorSector: Record<string, string[]>,
  caudalPorBloque: Map<string, number>,
): ResultadoAuto {
  const colas = new Map(Object.entries(bloquesPorSector).map(([s, arr]) => [s, [...arr]]));
  const turnos: TurnoGenerado[] = TURNOS_FIJOS.map((_, orden) => ({ orden, bloques: [] as string[] }));
  // Se juntan con su `orden` y se ordenan al final por hora (no por prioridad
  // de llenado) — así se leen en el mismo orden que las filas de la tabla.
  const avisosPorOrden: { orden: number; texto: string }[] = [];
  const pendientes = () => [...colas.values()].reduce((a, q) => a + q.length, 0);

  for (const orden of ordenPorPrioridad()) {
    if (pendientes() === 0) break;
    type Candidato = { sector: string; codigo: string; caudal: number };
    const candidatos: Candidato[] = [];
    for (const [sector, cola] of colas) {
      if (cola.length) {
        const codigo = cola[0];
        candidatos.push({ sector, codigo, caudal: caudalPorBloque.get(codigo) ?? 0 });
      }
    }
    candidatos.sort((a, b) => b.caudal - a.caudal);

    const elegidos: Candidato[] = [];
    let suma = 0;
    for (const c of candidatos) {
      if (suma + c.caudal <= CAUDAL_MAX_LS) {
        elegidos.push(c);
        suma += c.caudal;
      }
    }

    const horaInicio = TURNOS_FIJOS[orden];
    if (!elegidos.length) {
      const masChico = [...candidatos].sort((a, b) => a.caudal - b.caudal)[0];
      if (masChico) {
        elegidos.push(masChico);
        suma = masChico.caudal;
        avisosPorOrden.push({
          orden,
          texto: `Turno ${horaInicio}: ${masChico.codigo} solo ya suma ${suma.toFixed(1)} L/s, sobre la meta de ${CAUDAL_MAX_LS}.`,
        });
      }
    } else if (suma < CAUDAL_MIN_LS) {
      avisosPorOrden.push({
        orden,
        texto: `Turno ${horaInicio}: quedó en ${suma.toFixed(1)} L/s, bajo la meta de ${CAUDAL_MIN_LS}.`,
      });
    }

    for (const c of elegidos) colas.get(c.sector)!.shift();
    turnos[orden].bloques = elegidos.map((c) => c.codigo);
  }

  const avisos = avisosPorOrden
    .sort((a, b) => a.orden - b.orden)
    .map((a) => a.texto);

  const sobrantes = pendientes();
  if (sobrantes > 0) {
    avisos.push(`Quedaron ${sobrantes} bloques sin turno disponible — no alcanzaron los 24 turnos del día.`);
  }

  return { turnos, avisos };
}
