import { BadRequestException, Inject, Injectable } from "@nestjs/common";
import { FUENTE_DATOS, type FuenteDatos } from "../datos/fuente-datos";
import { ProgramaDiarioStore } from "./programa-diario.store";
import { PlanificacionService } from "../planificacion/planificacion.service";
import {
  armarTurnos,
  corteDeCadena,
  encadenarDias,
  generarProgramaDiario,
  horasDelDia,
  horasDesde,
  turnosAGuardar,
  type DiaEncadenado,
  type DiaPorEncadenar,
} from "./programa-diario.logic";
import { lunesDe, sumarDias } from "../lib/fecha";
import { INICIO_DIA, INICIO_JORNADA, NOTA_PROGRAMA_DIARIO_DEFECTO } from "../contracts";
import type { Bloque, ProgramaDiario, ProgramaDiarioAutoRequest, ProgramaDiarioAutoResultado, ProgramaDiarioInput } from "../contracts";

/** De a cuántas semanas se retrocede buscando dónde empieza la cadena de riegos, y hasta cuántas. */
const SEMANAS_ATRAS = 4;
const SEMANAS_TOPE = 52;

/**
 * Programación diaria: turno por turno (24 turnos de una hora; la hora de cada
 * uno es editable y se guarda con el día), qué bloque riega en cada sector. Ver `programa-diario.logic.ts` (motor del automático y reglas
 * de las horas) y `ProgramaDiarioStore` (persistencia).
 * PLANIFICACION_DISEÑO.md (programa diario).
 */
@Injectable()
export class ProgramaDiarioService {
  constructor(
    @Inject(FUENTE_DATOS) private readonly fuente: FuenteDatos,
    private readonly store: ProgramaDiarioStore,
    private readonly plan: PlanificacionService,
  ) {}

  /**
   * Horas con riego de cada día entre `desde` y `hasta`, un día tras otro: lo
   * guardado en la programación diaria y, si el día no tiene nada, lo que
   * propondría el automático con las horas de la planificación. No guarda nada.
   */
  async encadenado(campoId: string, desde: string, hasta: string): Promise<DiaEncadenado[]> {
    const bloques = await this.fuente.bloques(campoId);
    let lunes = lunesDe(sumarDias(desde, -7));
    let dias = await this.diasPorEncadenar(campoId, bloques, lunes, hasta);
    let corte = corteDeCadena(dias, desde);
    for (let n = SEMANAS_ATRAS; corte < 0 && n <= SEMANAS_TOPE; n += SEMANAS_ATRAS) {
      const antes = sumarDias(lunes, -7 * SEMANAS_ATRAS);
      dias = [...(await this.diasPorEncadenar(campoId, bloques, antes, sumarDias(lunes, -1))), ...dias];
      lunes = antes;
      corte = corteDeCadena(dias, desde);
    }
    const caudal = new Map(bloques.map((b) => [b.codigo, b.caudalLs]));
    return encadenarDias(dias.slice(Math.max(0, corte)), caudal).filter((d) => d.fecha >= desde);
  }

  /** Lo guardado y lo planificado de cada día entre un lunes y `hasta`. */
  private async diasPorEncadenar(campoId: string, bloques: Bloque[], lunes: string, hasta: string): Promise<DiaPorEncadenar[]> {
    const lunesLista: string[] = [];
    for (let l = lunes; l <= hasta; l = sumarDias(l, 7)) lunesLista.push(l);
    const [guardados, semanas] = await Promise.all([
      this.store.leerRango(campoId, lunes, hasta),
      Promise.all(lunesLista.map((l) => this.plan.planSemana(campoId, l))),
    ]);
    const planificado = new Map<string, Pick<DiaPorEncadenar, "bloquesPorSector" | "horasPorBloque">>();
    for (const s of semanas) {
      s.dias.forEach((fecha, i) => {
        const bloquesPorSector: Record<string, string[]> = {};
        const horasPorBloque: Record<string, number> = {};
        for (const b of bloques) {
          const h = s.horas[b.codigo]?.[i] ?? 0;
          if (h <= 0) continue;
          (bloquesPorSector[b.sector] ??= []).push(b.codigo);
          horasPorBloque[b.codigo] = h;
        }
        planificado.set(fecha, { bloquesPorSector, horasPorBloque });
      });
    }
    const dias: DiaPorEncadenar[] = [];
    for (let f = lunes; f <= hasta; f = sumarDias(f, 1)) dias.push({ fecha: f, guardado: guardados.get(f), ...planificado.get(f) });
    return dias;
  }

  async obtener(campoId: string, fecha: string): Promise<ProgramaDiario> {
    const [guardado, [{ partida }]] = await Promise.all([
      this.store.leer(campoId, fecha),
      this.encadenado(campoId, fecha, fecha),
    ]);
    const guardados = guardado?.turnos ?? [];
    const inicio = guardado ? guardado.inicio : partida;
    const bloquesPorOrden = new Map(guardados.map((t) => [t.orden, t.bloques]));
    return {
      fecha,
      inicio,
      partida,
      turnos: horasDelDia(guardados, inicio).map((horaInicio, orden) => ({
        orden,
        horaInicio,
        bloques: bloquesPorOrden.get(orden) ?? [],
      })),
      guardado: guardado != null,
      nota: guardado?.nota ?? NOTA_PROGRAMA_DIARIO_DEFECTO,
      actualizadoEn: guardado?.actualizadoEn,
    };
  }

  async guardar(campoId: string, input: ProgramaDiarioInput): Promise<ProgramaDiario> {
    return (await this.guardarDias(campoId, [input]))[0];
  }

  /** Guarda varios días a la vez: o quedan todos, o ninguno (mandar un riego a otro día toca los dos). */
  async guardarDias(campoId: string, inputs: ProgramaDiarioInput[]): Promise<ProgramaDiario[]> {
    if (new Set(inputs.map((d) => d.fecha)).size !== inputs.length) throw new BadRequestException("Hay un día repetido.");
    // `ProgramaDiarioStore.guardarPrisma` ignoraba en silencio los códigos de
    // bloque que no pertenecen al campo (`uuidByCode.get(c)` -> undefined,
    // se filtraban sin avisar). Se rechaza acá, antes de tocar el store.
    const validos = new Set((await this.fuente.bloques(campoId)).map((b) => b.codigo));
    const invalidos = [...new Set(inputs.flatMap((d) => d.turnos.flatMap((t) => t.bloques)))].filter((c) => !validos.has(c));
    if (invalidos.length) {
      throw new BadRequestException(`Bloque(s) inválidos para el campo ${campoId}: ${invalidos.join(", ")}`);
    }
    const dias = await Promise.all(
      inputs.map(async (input) => {
        // Un turno sin hora en el pedido conserva la que ya tenía ese día.
        const previo = await this.store.leer(campoId, input.fecha);
        // Sin `inicio` en el pedido (pestañas abiertas de antes): el que tenía el día o, si es nuevo, su
        // primera hora. Desde las 17:00, para esa pestaña son las del día anterior: formato anterior.
        const primera = input.turnos.find((t) => t.orden === 0)?.horaInicio ?? INICIO_DIA;
        const deAntes = previo ? previo.inicio : primera >= INICIO_JORNADA ? null : primera;
        const inicio = input.inicio !== undefined ? input.inicio : deAntes;
        const mismas = previo && previo.inicio === inicio ? previo.turnos : [];
        let armados;
        try {
          armados = armarTurnos(horasDelDia(mismas, inicio), input.turnos, inicio);
        } catch (e) {
          throw new BadRequestException((e as Error).message);
        }
        // Se guarda lo que tiene bloques o una hora distinta de la base: así un
        // día típico sigue siendo de pocas filas y la hora editada de un turno
        // vacío tampoco se pierde.
        const turnos = turnosAGuardar(armados, inicio);
        return { fecha: input.fecha, inicio, turnos, nota: input.nota, siVersion: input.siVersion };
      }),
    );
    const versiones = await this.store.guardar(campoId, dias);
    return Promise.all(
      inputs.map(async ({ fecha }) => {
        const dia = await this.obtener(campoId, fecha);
        return versiones.has(fecha) ? { ...dia, actualizadoEn: versiones.get(fecha) } : dia;
      }),
    );
  }

  async auto(campoId: string, req: ProgramaDiarioAutoRequest): Promise<ProgramaDiarioAutoResultado> {
    const caudalPorBloque = new Map((await this.fuente.bloques(campoId)).map((b) => [b.codigo, b.caudalLs]));
    return generarProgramaDiario(req.bloquesPorSector, caudalPorBloque, req.horas ?? horasDesde(INICIO_DIA), req.horasPorBloque);
  }
}
