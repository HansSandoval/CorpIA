import { Body, Controller, Get, Param, Post, Put, Query, UseGuards } from "@nestjs/common";
import { CampoAccessGuard } from "../common/guards/campo-access.guard";
import { PlanificacionService } from "./planificacion.service";
import type {
  AutoPlanRequest,
  AyudaContextual,
  EtoHistoricoInput,
  PlanSemanaInput,
} from "../contracts";

@Controller("campos/:campoId")
@UseGuards(CampoAccessGuard)
export class PlanificacionController {
  constructor(private readonly planificacion: PlanificacionService) {}

  /** Compat: punto de partida crudo de una semana. */
  @Get("riego/semana")
  semana(@Param("campoId") campoId: string, @Query("lunes") lunes: string) {
    return this.planificacion.semana(campoId, lunes);
  }

  @Get("resumen")
  resumen(@Param("campoId") campoId: string, @Query("mes") mes?: string) {
    return this.planificacion.resumen(campoId, mes);
  }

  // --------------------------------------------------------- plan de la semana

  @Get("planificacion/semana")
  planSemana(@Param("campoId") campoId: string, @Query("lunes") lunes: string) {
    return this.planificacion.planSemana(campoId, lunes);
  }

  @Put("planificacion/semana")
  guardarPlan(@Param("campoId") campoId: string, @Body() body: PlanSemanaInput) {
    return this.planificacion.guardarPlan(campoId, body);
  }

  @Post("planificacion/semana/auto")
  auto(@Param("campoId") campoId: string, @Body() body: AutoPlanRequest) {
    return this.planificacion.auto(campoId, body);
  }

  // ------------------------------------------------------------- ETo histórico

  @Get("planificacion/eto-historico")
  etoHistorico(@Param("campoId") campoId: string) {
    return this.planificacion.etoHistorico(campoId);
  }

  @Put("planificacion/eto-historico")
  guardarEtoHistorico(@Param("campoId") campoId: string, @Body() body: EtoHistoricoInput) {
    return this.planificacion.guardarEtoHistorico(campoId, body);
  }

  // ---------------------------------------------------------- ayuda contextual

  @Get("planificacion/ayuda")
  ayuda(@Param("campoId") campoId: string, @Query("mes") mes?: string) {
    return this.planificacion.ayuda(campoId, mes ? Number(mes) : undefined);
  }

  @Put("planificacion/ayuda")
  guardarAyuda(@Param("campoId") campoId: string, @Body() body: AyudaContextual[]) {
    return this.planificacion.guardarAyuda(campoId, body);
  }

  // ------------------------------------------------------------- caudalímetro

  @Get("planificacion/caudalimetro")
  caudalimetro(@Param("campoId") campoId: string, @Query("anio") anio?: string) {
    return this.planificacion.caudalimetro(campoId, anio ? Number(anio) : undefined);
  }
}
