import { Body, Controller, Get, Param, Post, Put, Query, UseGuards } from "@nestjs/common";
import { CampoAccessGuard } from "../common/guards/campo-access.guard";
import { ProgramaDiarioService } from "./programa-diario.service";
import type { ProgramaDiarioAutoRequest, ProgramaDiarioInput } from "../contracts";

@Controller("campos/:campoId/programa-diario")
@UseGuards(CampoAccessGuard)
export class ProgramaDiarioController {
  constructor(private readonly programa: ProgramaDiarioService) {}

  @Get()
  obtener(@Param("campoId") campoId: string, @Query("fecha") fecha: string) {
    return this.programa.obtener(campoId, fecha);
  }

  @Put()
  guardar(@Param("campoId") campoId: string, @Body() body: ProgramaDiarioInput) {
    return this.programa.guardar(campoId, body);
  }

  @Post("auto")
  auto(@Param("campoId") campoId: string, @Body() body: ProgramaDiarioAutoRequest) {
    return this.programa.auto(campoId, body);
  }
}
