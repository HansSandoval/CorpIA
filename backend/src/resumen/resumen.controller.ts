import { Body, Controller, Get, HttpCode, Param, Post, Query, Req, UseGuards } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import type { Request } from "express";
import { CampoAccessGuard } from "../common/guards/campo-access.guard";
import { SoloCalculo, UsuarioActual } from "../auth/guards";
import type { UsuarioAutenticado } from "../auth/auth.service";
import { ipDe } from "../auditoria/auditoria.service";
import { LunesOpcionalQueryDto } from "../common/dto/queries.dto";
import { EnviarResumenDto } from "./dto/enviar-resumen.dto";
import { ResumenEjecutivoService } from "./resumen.service";

/** Envíos de resumen por IP: suficientes para uso normal, no para spam. */
const LIMITE_ENVIO = { default: { limit: Number(process.env.RESUMEN_ENVIOS_10MIN ?? 10), ttl: 600_000 } };

@Controller("campos/:campoId/resumen/ejecutivo")
@UseGuards(CampoAccessGuard)
export class ResumenController {
  constructor(private readonly resumen: ResumenEjecutivoService) {}

  @Get()
  ejecutivo(@Param("campoId") campoId: string, @Query() query: LunesOpcionalQueryDto) {
    return this.resumen.construir(campoId, query.lunes);
  }

  /**
   * Enviar el resumen por correo. Lo puede hacer cualquier rol que ve el campo
   * (también auditor): no modifica datos (`@SoloCalculo`). Solo a usuarios de la
   * app o dominios de la empresa, y queda en la bitácora con los destinatarios.
   */
  @Post("enviar")
  @HttpCode(200)
  @SoloCalculo()
  @Throttle(LIMITE_ENVIO)
  enviar(
    @Param("campoId") campoId: string,
    @Body() body: EnviarResumenDto,
    @UsuarioActual() u: UsuarioAutenticado,
    @Req() req: Request,
  ) {
    return this.resumen.enviar(campoId, body.destinatarios, body.lunes, { usuarioId: u.id, ip: ipDe(req) });
  }
}
