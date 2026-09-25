import { Controller, Get, Param, UseGuards } from "@nestjs/common";
import { CampoAccessGuard } from "../common/guards/campo-access.guard";
import { AutenticadoGuard } from "../auth/guards";
import { CamposService } from "./campos.service";

@Controller("campos")
export class CamposController {
  constructor(private readonly campos: CamposService) {}

  @Get()
  @UseGuards(AutenticadoGuard)
  listar() {
    return this.campos.campos();
  }

  @Get(":campoId")
  @UseGuards(CampoAccessGuard)
  uno(@Param("campoId") campoId: string) {
    return this.campos.campo(campoId);
  }

  @Get(":campoId/bloques")
  @UseGuards(CampoAccessGuard)
  bloques(@Param("campoId") campoId: string) {
    return this.campos.bloques(campoId);
  }

  @Get(":campoId/plantillas")
  @UseGuards(CampoAccessGuard)
  plantillas(@Param("campoId") campoId: string) {
    return this.campos.plantillas(campoId);
  }

  @Get(":campoId/clima/eto-historico")
  @UseGuards(CampoAccessGuard)
  etoHistorico(@Param("campoId") campoId: string) {
    return this.campos.etoHistorico(campoId);
  }
}
