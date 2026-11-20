/**
 * Motor de la programación diaria — puro. Reparte los bloques pendientes de
 * cada sector entre los 24 turnos del día, uno por hora exacta (`TURNOS_BASE`
 * si no se le pasan otras `horas`; el automático no inventa turnos, solo
 * decide qué bloque va en cada uno). El caudal simultáneo de cada turno (suma
 * de L/s de los bloques que abren ahí, a lo más uno por sector) queda lo más
 * cerca posible de la ventana [CAUDAL_MIN_LS, CAUDAL_MAX_LS] sin pasarse.
 * Heurística first-fit-decreasing: en cada turno, toma el primer bloque
 * pendiente de cada sector, los ordena de mayor a menor caudal, y los va
 * sumando mientras no se pase de la meta.
 *
 * Los turnos se llenan en orden de **prioridad horaria**, no en el orden del
 * día: primero el horario conveniente [VENTANA_INICIO, VENTANA_FIN]
 * (personal en planta), después la tarde hasta HORA_TARDE_FIN como segunda
 * opción, y recién al final la noche — solo si no alcanzó en las dos
 * anteriores. Como cada turno alcanza para casi todos los sectores a la vez,
 * en la práctica la noche solo se usa cuando un sector tiene más bloques
 * pendientes ese día que turnos en las franjas mejores.
 *
 * También tiene las reglas de las **horas editables**: `horasDelDia` (qué
 * hora tiene cada turno de un día guardado), `armarTurnos` (valida y ordena
 * lo que llega del editor) y `ordenarPorHora`.
 *
 * Port de `backend/src/programa-diario/programa-diario.logic.ts` — misma
 * lógica, duplicación deliberada (como `plan-auto.logic.ts` / `planAuto.ts`).
 */
import { CAUDAL_MAX_LS, CAUDAL_MIN_LS, HORA_TARDE_FIN, INICIO_JORNADA, TURNOS_BASE, VENTANA_FIN, VENTANA_INICIO } from "@/api/types";

export interface TurnoGenerado {
  orden: number;
  bloques: string[];
}

export interface ResultadoAuto {
  turnos: TurnoGenerado[];
  avisos: string[];
}

/** Órdenes de `horas` agrupados por prioridad: conveniente, tarde, noche. */
function ordenPorPrioridad(horas: readonly string[]): number[] {
  const conveniente: number[] = [];
  const tarde: number[] = [];
  const noche: number[] = [];
  horas.forEach((hora, orden) => {
    if (hora >= VENTANA_INICIO && hora <= VENTANA_FIN) conveniente.push(orden);
    else if (hora > VENTANA_FIN && hora <= HORA_TARDE_FIN) tarde.push(orden);
    else noche.push(orden);
  });
  return [...conveniente, ...tarde, ...noche];
}

const FORMATO_HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Minutos desde el inicio de la jornada (17:00): 17:00 → 0, 00:00 → 420, 16:59 → 1439. */
function minutosDeJornada(hora: string): number {
  const [h, m] = hora.split(":").map(Number);
  const [h0, m0] = INICIO_JORNADA.split(":").map(Number);
  return (((h * 60 + m - (h0 * 60 + m0)) % 1440) + 1440) % 1440;
}

/** Las horas con que se guardaron los días anteriores al cambio a hora exacta (17:30 … 16:30). */
const TURNOS_ANTERIORES = TURNOS_BASE.map((h) => h.replace(":00", ":30"));

/**
 * Hora de cada uno de los 24 turnos de un día, dado lo que hay guardado de
 * él. Lo no guardado (turno vacío con la hora de siempre) toma la hora base;
 * un día guardado con las horas de antes (y media) se sigue mostrando con ellas.
 */
export function horasDelDia(guardados: { orden: number; horaInicio: string }[]): string[] {
  const anterior = guardados.length > 0 && guardados.every((t) => t.horaInicio === TURNOS_ANTERIORES[t.orden]);
  const horas = [...(anterior ? TURNOS_ANTERIORES : TURNOS_BASE)];
  for (const t of guardados) if (t.orden >= 0 && t.orden < horas.length) horas[t.orden] = t.horaInicio;
  return horas;
}

export interface TurnoArmado {
  orden: number;
  horaInicio: string;
  bloques: string[];
}

/** Ordena los turnos por hora (desde el inicio de la jornada) y les vuelve a numerar el `orden`. */
export function ordenarPorHora<T extends { orden: number; horaInicio: string }>(turnos: T[]): T[] {
  return [...turnos]
    .sort((a, b) => minutosDeJornada(a.horaInicio) - minutosDeJornada(b.horaInicio))
    .map((t, orden) => ({ ...t, orden }));
}

/**
 * Arma los 24 turnos de un día a partir de las horas de base y de lo editado
 * (`orden` + hora opcional + bloques). Una hora mal escrita o repetida es un
 * error: dos turnos a la misma hora no tienen sentido. El resultado sale
 * ordenado por hora, con el `orden` renumerado.
 */
export function armarTurnos(
  horasBase: readonly string[],
  editados: { orden: number; horaInicio?: string; bloques: string[] }[],
): TurnoArmado[] {
  const turnos: TurnoArmado[] = horasBase.map((horaInicio, orden) => ({ orden, horaInicio, bloques: [] }));
  for (const e of editados) {
    const t = turnos[e.orden];
    if (!t) continue;
    if (e.horaInicio !== undefined) t.horaInicio = e.horaInicio;
    t.bloques = e.bloques;
  }
  for (const t of turnos) {
    if (!FORMATO_HORA.test(t.horaInicio)) throw new Error(`Hora inválida: "${t.horaInicio}" (formato HH:MM).`);
  }
  const repetida = turnos.find((t, i) => turnos.findIndex((o) => o.horaInicio === t.horaInicio) !== i);
  if (repetida) throw new Error(`Dos turnos no pueden tener la misma hora (${repetida.horaInicio}).`);
  return ordenarPorHora(turnos);
}

export function generarProgramaDiario(
  bloquesPorSector: Record<string, string[]>,
  caudalPorBloque: Map<string, number>,
  horas: readonly string[] = TURNOS_BASE,
): ResultadoAuto {
  const colas = new Map(Object.entries(bloquesPorSector).map(([s, arr]) => [s, [...arr]]));
  const turnos: TurnoGenerado[] = horas.map((_, orden) => ({ orden, bloques: [] as string[] }));
  // Se juntan con su `orden` y se ordenan al final por hora (no por prioridad
  // de llenado) — así se leen en el mismo orden que las filas de la tabla.
  const avisosPorOrden: { orden: number; texto: string }[] = [];
  const pendientes = () => [...colas.values()].reduce((a, q) => a + q.length, 0);

  for (const orden of ordenPorPrioridad(horas)) {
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

    const horaInicio = horas[orden];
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
    avisos.push(`Quedaron ${sobrantes} bloques sin turno disponible — no alcanzaron los ${horas.length} turnos del día.`);
  }

  return { turnos, avisos };
}
