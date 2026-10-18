import {
  Body,
  Controller,
  DefaultValuePipe,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from "@nestjs/common";
import type { Request } from "express";
import { AutenticadoGuard, Roles, UsuarioActual } from "../auth/guards";
import type { UsuarioAutenticado } from "../auth/auth.service";
import { AuditoriaService, ipDe } from "../auditoria/auditoria.service";
import { UsuariosService } from "./usuarios.service";
import { UsuarioCrearDto, UsuarioEditarDto } from "./usuarios.dto";

/** Administración de usuarios: solo el rol `admin`. */
@Controller("usuarios")
@UseGuards(AutenticadoGuard)
@Roles("admin")
export class UsuariosController {
  constructor(
    private readonly usuarios: UsuariosService,
    private readonly auditoria: AuditoriaService,
  ) {}

  @Get()
  listar() {
    return this.usuarios.listar();
  }

  @Get("campos")
  campos() {
    return this.usuarios.camposDisponibles();
  }

  @Get("auditoria")
  auditoriaListar(
    @Query("limite", new DefaultValuePipe(100), ParseIntPipe) limite: number,
    @Query("usuarioId", new ParseUUIDPipe({ optional: true })) usuarioId?: string,
  ) {
    return this.auditoria.listar(limite, usuarioId);
  }

  /** Manda un correo de prueba al correo del propio admin: así se comprueba el SMTP sin crear cuentas. */
  @Post("probar-correo")
  probarCorreo(@UsuarioActual() actor: UsuarioAutenticado) {
    return this.usuarios.probarCorreo(actor);
  }

  @Post()
  crear(@Body() dto: UsuarioCrearDto, @UsuarioActual() actor: UsuarioAutenticado, @Req() req: Request) {
    return this.usuarios.crear(dto, { actor, ip: ipDe(req) });
  }

  @Patch(":id")
  editar(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: UsuarioEditarDto,
    @UsuarioActual() actor: UsuarioAutenticado,
    @Req() req: Request,
  ) {
    return this.usuarios.editar(id, dto, { actor, ip: ipDe(req) });
  }

  @Post(":id/restablecer-password")
  restablecer(@Param("id", ParseUUIDPipe) id: string, @UsuarioActual() actor: UsuarioAutenticado, @Req() req: Request) {
    return this.usuarios.restablecerPassword(id, { actor, ip: ipDe(req) });
  }

  @Delete(":id")
  desactivar(@Param("id", ParseUUIDPipe) id: string, @UsuarioActual() actor: UsuarioAutenticado, @Req() req: Request) {
    return this.usuarios.desactivar(id, { actor, ip: ipDe(req) });
  }
}
