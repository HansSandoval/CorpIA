import { Inject, Injectable } from "@nestjs/common";
import { FUENTE_DATOS, type FuenteDatos } from "../datos/fuente-datos";
import type { ClimaDia } from "../contracts";

/**
 * Clima diario (ETo, precipitación) desde `clima_diario`. Fase 2: un job trae
 * ETo + lluvia de WiseConn y hace upsert sin pisar lo que sea `fuente = 'manual'`.
 */
@Injectable()
export class ClimaService {
  constructor(@Inject(FUENTE_DATOS) private readonly fuente: FuenteDatos) {}

  diario(campoId: string, desde?: string, hasta?: string): Promise<ClimaDia[]> {
    return this.fuente.clima(campoId, desde, hasta);
  }
}
