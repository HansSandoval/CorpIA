import { BadRequestException, Body, Controller, Get, Param, Put, Query, UseGuards } from "@nestjs/common";
import { CualquierRolEdita, UsuarioActual } from "../auth/guards";
import type { UsuarioAutenticado } from "../auth/auth.service";
import { CampoAccessGuard } from "../common/guards/campo-access.guard";
import { RangoTurnosQueryDto } from "./dto/turnos.dto";
import { TurnosService } from "./turnos.service";

/** Más de esto de una vez no lo pide la pantalla (un año y medio + una semana). */
const DIAS_MAXIMOS = 600;

/**
 * Turnos del personal de riego. Leer: cualquier rol. Guardar: por ahora
 * cualquier rol con sesión, también auditor (`@CualquierRolEdita`).
 */
@Controller("campos/:campoId/turnos")
@UseGuards(CampoAccessGuard)
export class TurnosController {
  constructor(private readonly turnos: TurnosService) {}

  @Get()
  datos(@Param("campoId") campoId: string) {
    return this.turnos.datos(campoId);
  }

  /** El cuerpo es el objeto completo de turnos (su forma la revisa `validarTurnos`) con la `version` que se leyó. */
  @Put()
  @CualquierRolEdita()
  guardar(@Param("campoId") campoId: string, @Body() body: Record<string, unknown>, @UsuarioActual() usuario: UsuarioAutenticado) {
    return this.turnos.guardar(campoId, body, usuario?.id ?? null);
  }

  @Get("riego")
  riego(@Param("campoId") campoId: string, @Query() q: RangoTurnosQueryDto) {
    const dias = (Date.parse(q.hasta) - Date.parse(q.desde)) / 86_400_000;
    if (!(dias >= 0 && dias <= DIAS_MAXIMOS)) throw new BadRequestException("Rango de fechas no válido.");
    return this.turnos.riego(campoId, q.desde, q.hasta);
  }
}
