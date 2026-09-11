import { Injectable } from "@nestjs/common";
import { DatosService } from "../datos/datos.service";
import * as m from "../datos/mappers";
import type { ClimaDia } from "../contracts";

/**
 * Clima diario (ETo, precipitación).
 *
 * Fase 1: ETo del Excel Registro Riegos.
 * Fase 2: job programado que trae ETo + lluvia de la estación WiseConn (port de
 * `referencia/python/wiseconn.py`) y hace upsert en `clima_diario` sin pisar lo
 * que sea `fuente = 'manual'`.
 */
@Injectable()
export class ClimaService {
  constructor(private readonly datos: DatosService) {}

  diario(_campoId: string, desde?: string, hasta?: string): ClimaDia[] {
    return m.climaDiario(this.datos.excel, desde, hasta);
  }
}
