import { Body, Controller, Get, Param, Put, Query, UseGuards } from "@nestjs/common";
import { CampoAccessGuard } from "../common/guards/campo-access.guard";
import { RiegoService } from "./riego.service";
import type { RiegoLargoInput } from "../contracts";

@Controller("campos/:campoId/riego")
@UseGuards(CampoAccessGuard)
export class RiegoController {
  constructor(private readonly riego: RiegoService) {}

  @Get("registro")
  registro(
    @Param("campoId") campoId: string,
    @Query("desde") desde?: string,
    @Query("hasta") hasta?: string,
  ) {
    return this.riego.registro(campoId, desde, hasta);
  }

  @Get("mensual")
  mensual(@Param("campoId") campoId: string, @Query("anio") anio?: string) {
    return this.riego.mensual(campoId, anio ? Number(anio) : undefined);
  }

  @Get("largo")
  largo(@Param("campoId") campoId: string) {
    return this.riego.riegoLargo(campoId);
  }

  @Put("largo")
  guardarLargo(@Param("campoId") campoId: string, @Body() body: RiegoLargoInput) {
    // Patch parcial: solo se reenvían las claves que realmente vinieron en el
    // body — una clave ausente no debe tocar el valor guardado (ver
    // `PlanStore.guardarRiegoLargo`). No reconstruir el objeto a mano acá,
    // eso volvería a poner ambas claves siempre presentes.
    const { bloqueId, ...patch } = body;
    return this.riego.guardarRiegoLargo(campoId, bloqueId, patch);
  }
}
