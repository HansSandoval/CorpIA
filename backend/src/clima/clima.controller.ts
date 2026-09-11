import { Controller, Get, Param, Query, UseGuards } from "@nestjs/common";
import { CampoAccessGuard } from "../common/guards/campo-access.guard";
import { ClimaService } from "./clima.service";

@Controller("campos/:campoId/clima")
@UseGuards(CampoAccessGuard)
export class ClimaController {
  constructor(private readonly clima: ClimaService) {}

  @Get("diario")
  diario(
    @Param("campoId") campoId: string,
    @Query("desde") desde?: string,
    @Query("hasta") hasta?: string,
  ) {
    return this.clima.diario(campoId, desde, hasta);
  }
}
