import { Injectable, NotFoundException } from "@nestjs/common";
import { CamposRepository } from "./campos.repository";
import type { Bloque, Campo, EtoHistoricoMes, Plantilla } from "../contracts";

@Injectable()
export class CamposService {
  constructor(private readonly repo: CamposRepository) {}

  campos(): Campo[] {
    return this.repo.listarCampos();
  }

  campo(campoId: string): Campo {
    const c = this.repo.listarCampos().find((x) => x.id === campoId);
    if (!c) throw new NotFoundException(`Campo ${campoId} no existe`);
    return c;
  }

  bloques(campoId: string): Bloque[] {
    this.campo(campoId);
    return this.repo.listarBloques(campoId);
  }

  plantillas(campoId: string): Plantilla[] {
    this.campo(campoId);
    return this.repo.listarPlantillas(campoId);
  }

  etoHistorico(campoId: string): EtoHistoricoMes[] {
    this.campo(campoId);
    return this.repo.etoHistorico();
  }
}
