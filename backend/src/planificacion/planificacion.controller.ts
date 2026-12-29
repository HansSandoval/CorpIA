import { Body, Controller, Get, Param, ParseArrayPipe, Post, Put, Query, UseGuards } from "@nestjs/common";
import { CampoAccessGuard } from "../common/guards/campo-access.guard";
import { SoloCalculo } from "../auth/guards";
import { PlanificacionService } from "./planificacion.service";
import { LunesQueryDto, PlanSemanaInputDto } from "./dto/plan-semana-input.dto";
import { AutoPlanRequestDto } from "./dto/auto-plan-request.dto";
import { EtoHistoricoInputDto } from "./dto/eto-historico-input.dto";
import { AyudaContextualDto } from "./dto/ayuda-contextual.dto";
import { AnioQueryDto, MesAnioQueryDto, MesNumQueryDto } from "../common/dto/queries.dto";

@Controller("campos/:campoId")
@UseGuards(CampoAccessGuard)
export class PlanificacionController {
  constructor(private readonly planificacion: PlanificacionService) {}

  /** Compat: punto de partida crudo de una semana. */
  @Get("riego/semana")
  semana(@Param("campoId") campoId: string, @Query() query: LunesQueryDto) {
    return this.planificacion.semana(campoId, query.lunes);
  }

  @Get("resumen")
  resumen(@Param("campoId") campoId: string, @Query() query: MesAnioQueryDto) {
    return this.planificacion.resumen(campoId, query.mes);
  }

  // --------------------------------------------------------- plan de la semana

  @Get("planificacion/semana")
  planSemana(@Param("campoId") campoId: string, @Query() query: LunesQueryDto) {
    return this.planificacion.planSemana(campoId, query.lunes);
  }

  @Put("planificacion/semana")
  guardarPlan(@Param("campoId") campoId: string, @Body() body: PlanSemanaInputDto) {
    return this.planificacion.guardarPlan(campoId, body);
  }

  @Post("planificacion/semana/auto")
  @SoloCalculo()
  auto(@Param("campoId") campoId: string, @Body() body: AutoPlanRequestDto) {
    return this.planificacion.auto(campoId, body);
  }

  /** Días por semana de cada bloque la última vez que se planificó así, para no marcarlos de nuevo. */
  @Get("planificacion/riegos-semana")
  async riegosSemana(@Param("campoId") campoId: string) {
    return { riegosSemana: await this.planificacion.ultimosRiegosSemana(campoId) };
  }

  // ------------------------------------------------------------- ETo histórico

  @Get("planificacion/eto-historico")
  etoHistorico(@Param("campoId") campoId: string) {
    return this.planificacion.etoHistorico(campoId);
  }

  @Put("planificacion/eto-historico")
  guardarEtoHistorico(@Param("campoId") campoId: string, @Body() body: EtoHistoricoInputDto) {
    return this.planificacion.guardarEtoHistorico(campoId, body);
  }

  // ---------------------------------------------------------- ayuda contextual

  @Get("planificacion/ayuda")
  ayuda(@Param("campoId") campoId: string, @Query() query: MesNumQueryDto) {
    return this.planificacion.ayuda(campoId, query.mes);
  }

  /**
   * El body es un array crudo (`AyudaContextual[]`, sin envolver) — se valida
   * con `ParseArrayPipe` en vez del `ValidationPipe` global, que no baja a
   * validar arrays de nivel superior sin envolverlos en un objeto (y
   * envolverlos cambiaría el contrato público).
   */
  @Put("planificacion/ayuda")
  guardarAyuda(
    @Param("campoId") campoId: string,
    @Body(new ParseArrayPipe({ items: AyudaContextualDto, whitelist: true, forbidNonWhitelisted: true }))
    body: AyudaContextualDto[],
  ) {
    return this.planificacion.guardarAyuda(campoId, body);
  }

  // ------------------------------------------------------------- caudalímetro

  @Get("planificacion/caudalimetro")
  caudalimetro(@Param("campoId") campoId: string, @Query() query: AnioQueryDto) {
    return this.planificacion.caudalimetro(campoId, query.anio);
  }
}
