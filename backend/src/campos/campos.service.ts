import { Injectable, NotFoundException } from "@nestjs/common";
import { CamposRepository } from "./campos.repository";
import type { Bloque, Campo, EtoHistoricoMes, Plantilla } from "../contracts";

@Injectable()
export class CamposService {
  constructor(private readonly repo: CamposRepository) {}

  campos(): Promise<Campo[]> {
    return this.repo.listarCampos();
  }

  async campo(campoId: string): Promise<Campo> {
    const c = (await this.repo.listarCampos()).find((x) => x.id === campoId);
    if (!c) throw new NotFoundException(`Campo ${campoId} no existe`);
    return c;
  }

  bloques(campoId: string): Promise<Bloque[]> {
    return this.repo.listarBloques(campoId);
  }

  plantillas(campoId: string): Promise<Plantilla[]> {
    return this.repo.listarPlantillas(campoId);
  }

  etoHistorico(campoId: string): Promise<EtoHistoricoMes[]> {
    return this.repo.etoHistorico(campoId);
  }
}
