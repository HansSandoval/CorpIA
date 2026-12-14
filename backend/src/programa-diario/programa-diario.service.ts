import { BadRequestException, Inject, Injectable } from "@nestjs/common";
import { FUENTE_DATOS, type FuenteDatos } from "../datos/fuente-datos";
import { ProgramaDiarioStore } from "./programa-diario.store";
import { armarTurnos, generarProgramaDiario, horasDelDia } from "./programa-diario.logic";
import { NOTA_PROGRAMA_DIARIO_DEFECTO, TURNOS_BASE } from "../contracts";
import type { ProgramaDiario, ProgramaDiarioAutoRequest, ProgramaDiarioAutoResultado, ProgramaDiarioInput } from "../contracts";

/**
 * Programación diaria: turno por turno (24 turnos, uno por hora exacta; la
 * hora de cada uno es editable y se guarda con el día), qué bloque abre en
 * cada sector. Ver `programa-diario.logic.ts` (motor del automático y reglas
 * de las horas) y `ProgramaDiarioStore` (persistencia).
 * PLANIFICACION_DISEÑO.md (programa diario).
 */
@Injectable()
export class ProgramaDiarioService {
  constructor(
    @Inject(FUENTE_DATOS) private readonly fuente: FuenteDatos,
    private readonly store: ProgramaDiarioStore,
  ) {}

  async obtener(campoId: string, fecha: string): Promise<ProgramaDiario> {
    const guardado = await this.store.leer(campoId, fecha);
    const guardados = guardado?.turnos ?? [];
    const bloquesPorOrden = new Map(guardados.map((t) => [t.orden, t.bloques]));
    return {
      fecha,
      turnos: horasDelDia(guardados).map((horaInicio, orden) => ({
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
        let armados;
        try {
          armados = armarTurnos(horasDelDia(previo?.turnos ?? []), input.turnos);
        } catch (e) {
          throw new BadRequestException((e as Error).message);
        }
        // Se guarda lo que tiene bloques o una hora distinta de la base: así un
        // día típico sigue siendo de pocas filas y la hora editada de un turno
        // vacío tampoco se pierde.
        const turnos = armados.filter((t) => t.bloques.length > 0 || t.horaInicio !== TURNOS_BASE[t.orden]);
        return { fecha: input.fecha, turnos, nota: input.nota, siVersion: input.siVersion };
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
    return generarProgramaDiario(req.bloquesPorSector, caudalPorBloque, req.horas ?? TURNOS_BASE);
  }
}
