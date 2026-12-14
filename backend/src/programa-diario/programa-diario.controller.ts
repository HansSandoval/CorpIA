import { Body, Controller, Get, Param, Post, Put, Query, UseGuards } from "@nestjs/common";
import { CampoAccessGuard } from "../common/guards/campo-access.guard";
import { SoloCalculo } from "../auth/guards";
import { ProgramaDiarioService } from "./programa-diario.service";
import { FechaQueryDto, ProgramaDiarioInputDto, ProgramaDiasInputDto } from "./dto/programa-diario-input.dto";
import { ProgramaDiarioAutoRequestDto } from "./dto/programa-diario-auto-request.dto";

@Controller("campos/:campoId/programa-diario")
@UseGuards(CampoAccessGuard)
export class ProgramaDiarioController {
  constructor(private readonly programa: ProgramaDiarioService) {}

  @Get()
  obtener(@Param("campoId") campoId: string, @Query() query: FechaQueryDto) {
    return this.programa.obtener(campoId, query.fecha);
  }

  @Put()
  guardar(@Param("campoId") campoId: string, @Body() body: ProgramaDiarioInputDto) {
    return this.programa.guardar(campoId, body);
  }

  /** Varios días en una sola operación (mandar un riego a otro día): o se guardan todos, o ninguno. */
  @Put("dias")
  guardarDias(@Param("campoId") campoId: string, @Body() body: ProgramaDiasInputDto) {
    return this.programa.guardarDias(campoId, body.dias);
  }

  @Post("auto")
  @SoloCalculo()
  auto(@Param("campoId") campoId: string, @Body() body: ProgramaDiarioAutoRequestDto) {
    return this.programa.auto(campoId, body);
  }
}
