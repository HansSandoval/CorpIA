import { Injectable } from "@nestjs/common";
import { DatosService } from "../datos/datos.service";
import * as m from "../datos/mappers";
import type { Bloque, Campo, EtoHistoricoMes, Plantilla } from "../contracts";

/**
 * Acceso a datos de campos/bloques/plantillas.
 *
 * TODO Fase 2: reemplazar el cuerpo de cada método por queries Prisma
 * (`this.prisma.campo.findMany()`, etc.). La firma no cambia.
 */
@Injectable()
export class CamposRepository {
  constructor(private readonly datos: DatosService) {}

  listarCampos(): Campo[] {
    return m.campos(this.datos.excel);
  }

  listarBloques(campoId: string): Bloque[] {
    return m.bloques(this.datos.excel, campoId);
  }

  listarPlantillas(campoId: string): Plantilla[] {
    return m.plantillas(this.datos.excel, campoId);
  }

  etoHistorico(): EtoHistoricoMes[] {
    return m.etoHistorico(this.datos.excel);
  }
}
