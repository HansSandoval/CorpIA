import { Controller, Get, Param, Query, UseGuards } from "@nestjs/common";
import { CampoAccessGuard } from "../common/guards/campo-access.guard";
import { ClimaService } from "./clima.service";
import { RangoFechasQueryDto } from "../common/dto/queries.dto";

@Controller("campos/:campoId/clima")
@UseGuards(CampoAccessGuard)
export class ClimaController {
  constructor(private readonly clima: ClimaService) {}

  @Get("diario")
  diario(@Param("campoId") campoId: string, @Query() query: RangoFechasQueryDto) {
    return this.clima.diario(campoId, query.desde, query.hasta);
  }
}
