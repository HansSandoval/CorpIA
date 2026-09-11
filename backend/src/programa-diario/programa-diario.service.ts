import { BadRequestException, Injectable } from "@nestjs/common";
import { DatosService } from "../datos/datos.service";
import * as m from "../datos/mappers";
import { ProgramaDiarioStore } from "./programa-diario.store";
import { generarProgramaDiario } from "./programa-diario.logic";
import { NOTA_PROGRAMA_DIARIO_DEFECTO, TURNOS_FIJOS } from "../contracts";
import type { ProgramaDiario, ProgramaDiarioAutoRequest, ProgramaDiarioAutoResultado, ProgramaDiarioInput } from "../contracts";

/**
 * Programación diaria: turno por turno (24 turnos FIJOS, ver `TURNOS_FIJOS`),
 * qué bloque abre en cada sector. Ver `programa-diario.logic.ts` (motor del
 * automático) y `ProgramaDiarioStore` (persistencia).
 * PLANIFICACION_DISEÑO.md (programa diario).
 */
@Injectable()
export class ProgramaDiarioService {
  constructor(
    private readonly datos: DatosService,
    private readonly store: ProgramaDiarioStore,
  ) {}

  async obtener(campoId: string, fecha: string): Promise<ProgramaDiario> {
    const guardado = await this.store.leer(campoId, fecha);
    const porHora = new Map((guardado?.turnos ?? []).map((t) => [t.horaInicio, t.bloques]));
    return {
      fecha,
      turnos: TURNOS_FIJOS.map((horaInicio, orden) => ({
        orden,
        horaInicio,
        bloques: porHora.get(horaInicio) ?? [],
      })),
      guardado: guardado != null,
      nota: guardado?.nota ?? NOTA_PROGRAMA_DIARIO_DEFECTO,
      actualizadoEn: guardado?.actualizadoEn,
    };
  }

  async guardar(campoId: string, input: ProgramaDiarioInput): Promise<ProgramaDiario> {
    // `ProgramaDiarioStore.guardarPrisma` ignoraba en silencio los códigos de
    // bloque que no pertenecen al campo (`uuidByCode.get(c)` -> undefined,
    // se filtraban sin avisar). Se rechaza acá, antes de tocar el store.
    const validos = new Set(m.bloques(this.datos.excel, campoId).map((b) => b.codigo));
    const invalidos = [...new Set(input.turnos.flatMap((t) => t.bloques))].filter((c) => !validos.has(c));
    if (invalidos.length) {
      throw new BadRequestException(`Bloque(s) inválidos para el campo ${campoId}: ${invalidos.join(", ")}`);
    }
    const porOrden = new Map(input.turnos.map((t) => [t.orden, t.bloques]));
    const turnos = TURNOS_FIJOS.map((horaInicio, orden) => ({
      orden,
      horaInicio,
      bloques: porOrden.get(orden) ?? [],
    })).filter((t) => t.bloques.length > 0);
    await this.store.guardar(campoId, input.fecha, turnos, input.nota ?? null, input.siVersion);
    return this.obtener(campoId, input.fecha);
  }

  auto(_campoId: string, req: ProgramaDiarioAutoRequest): ProgramaDiarioAutoResultado {
    const caudalPorBloque = new Map(this.datos.excel.bloques.map((b) => [b.codigo, b.caudal_lts_seg]));
    return generarProgramaDiario(req.bloquesPorSector, caudalPorBloque);
  }
}
