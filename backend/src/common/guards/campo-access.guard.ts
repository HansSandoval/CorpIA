import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import type { Request } from "express";
import { DatosService } from "../../datos/datos.service";
import { campos } from "../../datos/mappers";
import { AuthService, type UsuarioAutenticado } from "../../auth/auth.service";
import { PrismaService } from "../../prisma/prisma.service";
import type { RolUsuario } from "../../contracts";

interface JwtPayload {
  sub: string;
}

export type RequestConCampo = Request & {
  usuario?: UsuarioAutenticado;
  rolCampo?: RolUsuario;
};

/**
 * Aísla el multi-tenant: cada request a `/campos/:campoId/...` debe
 * pertenecer a un campo al que el usuario autenticado tiene acceso (tabla
 * `usuarios_campos`).
 *
 * Siempre valida que el campo EXISTA (404 si no) — eso cierra el hueco de
 * cross-tenant por `findFirst()` que tenían los stores de Postgres (ver su
 * comentario en `plan-store.ts`/`programa-diario.store.ts`).
 *
 * La validación de USUARIO (JWT + rol por campo) solo se exige si
 * `AUTH_ENFORCE=true` (ver `AuthModule`) — el frontend actual no tiene
 * pantalla de login, así que exigirlo siempre dejaría la app inusable hoy.
 * Con `AUTH_ENFORCE=true`: 401 sin JWT válido, 403 si el campo existe pero
 * el usuario no tiene fila en `usuarios_campos` para él. El rol resuelto
 * queda en `request.rolCampo` para guards/handlers posteriores.
 */
@Injectable()
export class CampoAccessGuard implements CanActivate {
  private readonly log = new Logger(CampoAccessGuard.name);

  constructor(
    private readonly datos: DatosService,
    private readonly auth: AuthService,
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<RequestConCampo>();
    // Express tipa los params como `string | string[]` (por rutas comodín);
    // en `/campos/:campoId/...` siempre es un único string.
    const campoId = req.params.campoId as string;

    if (!campos(this.datos.excel).some((c) => c.id === campoId)) {
      throw new NotFoundException(`Campo ${campoId} no existe`);
    }

    if (process.env.AUTH_ENFORCE !== "true") {
      this.log.debug(`acceso a campo ${campoId} (existe — sin validar dueño, auth no exigida)`);
      return true;
    }

    const token = extraerBearer(req.headers.authorization);
    if (!token) throw new UnauthorizedException("Falta el token de autenticación.");

    let payload: JwtPayload;
    try {
      payload = this.jwt.verify<JwtPayload>(token);
    } catch {
      throw new UnauthorizedException("Token inválido o expirado.");
    }

    const usuario = await this.auth.usuarioActivoPorId(payload.sub);
    if (!usuario) throw new UnauthorizedException("Usuario inactivo o inexistente.");

    // `usuarios_campos.campo_id` es el UUID de Postgres, no el código de la ruta.
    const campoRow = await this.prisma.campo.findUnique({ where: { codigo: campoId } });
    if (!campoRow) {
      // El campo existe en el Excel (ya lo chequeamos arriba) pero no en
      // Postgres todavía — sin fila no hay a quién autorizar.
      throw new ForbiddenException("Este campo todavía no tiene control de acceso configurado.");
    }
    const rol = await this.auth.rolEnCampo(usuario.id, campoRow.id);
    if (!rol) throw new ForbiddenException("No tienes acceso a este campo.");

    req.usuario = usuario;
    req.rolCampo = rol;
    return true;
  }
}

function extraerBearer(header: string | string[] | undefined): string | null {
  const valor = Array.isArray(header) ? header[0] : header;
  if (!valor) return null;
  const [tipo, token] = valor.split(" ");
  return tipo === "Bearer" && token ? token : null;
}
