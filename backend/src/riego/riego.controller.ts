import { Body, Controller, Get, Param, Put, Query, UseGuards } from "@nestjs/common";
import { CampoAccessGuard } from "../common/guards/campo-access.guard";
import { RiegoService } from "./riego.service";
import { RiegoLargoInputDto } from "./dto/riego-largo-input.dto";
import { AnioQueryDto, RangoFechasQueryDto, TendenciaQueryDto } from "../common/dto/queries.dto";

@Controller("campos/:campoId/riego")
@UseGuards(CampoAccessGuard)
export class RiegoController {
  constructor(private readonly riego: RiegoService) {}

  @Get("registro")
  registro(@Param("campoId") campoId: string, @Query() query: RangoFechasQueryDto) {
    return this.riego.registro(campoId, query.desde, query.hasta);
  }

  /** Meses con riego registrado (índice para navegar el historial). */
  @Get("meses")
  meses(@Param("campoId") campoId: string) {
    return this.riego.meses(campoId);
  }

  @Get("mensual")
  mensual(@Param("campoId") campoId: string, @Query() query: AnioQueryDto) {
    return this.riego.mensual(campoId, query.anio);
  }

  @Get("largo")
  largo(@Param("campoId") campoId: string) {
    return this.riego.riegoLargo(campoId);
  }

  /** Plan vs. real — sin `desde`/`hasta`, la semana en curso. Ver `RiegoService.compararConPlan`. */
  @Get("comparacion")
  comparacion(@Param("campoId") campoId: string, @Query() query: RangoFechasQueryDto) {
    return this.riego.compararConPlan(campoId, query.desde, query.hasta);
  }

  /** Cumplimiento semana a semana (`semanas` hasta la semana de `lunes`; por defecto 8 hasta la actual). */
  @Get("tendencia")
  tendencia(@Param("campoId") campoId: string, @Query() query: TendenciaQueryDto) {
    return this.riego.tendencia(campoId, query.semanas, query.lunes);
  }

  @Put("largo")
  guardarLargo(@Param("campoId") campoId: string, @Body() body: RiegoLargoInputDto) {
    // Patch parcial: solo se reenvían las claves que realmente vinieron en el
    // body — una clave ausente no debe tocar el valor guardado (ver
    // `PlanStore.guardarRiegoLargo`). No reconstruir el objeto a mano acá,
    // eso volvería a poner ambas claves siempre presentes.
    const { bloqueId, ...patch } = body;
    return this.riego.guardarRiegoLargo(campoId, bloqueId, patch);
  }
}
