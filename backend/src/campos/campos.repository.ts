import { Inject, Injectable } from "@nestjs/common";
import { FUENTE_DATOS, type FuenteDatos } from "../datos/fuente-datos";
import type { Bloque, Campo, EtoHistoricoMes, Plantilla } from "../contracts";

/** Acceso a campos, bloques, plantillas y ETo histórico (Postgres vía `FuenteDatos`). */
@Injectable()
export class CamposRepository {
  constructor(@Inject(FUENTE_DATOS) private readonly fuente: FuenteDatos) {}

  listarCampos(): Promise<Campo[]> {
    return this.fuente.campos();
  }

  listarBloques(campoId: string): Promise<Bloque[]> {
    return this.fuente.bloques(campoId);
  }

  listarPlantillas(campoId: string): Promise<Plantilla[]> {
    return this.fuente.plantillas(campoId);
  }

  async etoHistorico(campoId: string): Promise<EtoHistoricoMes[]> {
    return (await this.fuente.etoHistorico(campoId)).meses;
  }
}
