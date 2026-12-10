import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  createParamDecorator,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { JwtService } from "@nestjs/jwt";
import type { Request } from "express";
import { AuthService, type UsuarioAutenticado } from "./auth.service";
import { jwtSecret, tokenDeRequest, type PayloadSesion } from "./sesion";
import type { RolUsuario } from "../contracts";

export type RequestAutenticado = Request & { usuario?: UsuarioAutenticado };

export const MENSAJE_DEBE_CAMBIAR = "Debes cambiar tu contraseña antes de continuar.";

const PERMITIR_PASSWORD_PENDIENTE = "permitirPasswordPendiente";
/** La ruta se puede usar aunque el usuario aún deba cambiar su clave inicial (me, cambiar clave, logout). */
export const PermitirPasswordPendiente = () => SetMetadata(PERMITIR_PASSWORD_PENDIENTE, true);

export const SOLO_CALCULO = "soloCalculo";
/**
 * POST que solo CALCULA una propuesta y no guarda nada (plan automático,
 * programa diario automático): cuenta como lectura para permisos y auditoría.
 */
export const SoloCalculo = () => SetMetadata(SOLO_CALCULO, true);

export const CUALQUIER_ROL = "cualquierRolEdita";
/**
 * Escritura que puede hacer cualquier rol con sesión, en cualquier campo
 * (también auditor). Por ahora solo Turnos, a pedido del dueño.
 */
export const CualquierRolEdita = () => SetMetadata(CUALQUIER_ROL, true);

const ROLES_KEY = "roles";
/** Restringe la ruta a estos roles globales (además de exigir sesión). */
export const Roles = (...roles: RolUsuario[]) => SetMetadata(ROLES_KEY, roles);

export const UsuarioActual = createParamDecorator((_d: unknown, ctx: ExecutionContext): UsuarioAutenticado => {
  return ctx.switchToHttp().getRequest<RequestAutenticado>().usuario!;
});

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Forma esperada del JWT de sesión: `sub` UUID, `tv` entero y caducidad (`exp`) obligatoria. */
export function payloadValido(p: unknown): p is PayloadSesion {
  if (typeof p !== "object" || p === null) return false;
  const { sub, tv, exp } = p as Record<string, unknown>;
  return typeof sub === "string" && UUID.test(sub) && (tv === undefined || (Number.isInteger(tv) && (tv as number) >= 0)) && typeof exp === "number";
}

/** Resuelve la sesión del request (cookie o Bearer) o lanza 401. Compartido por todos los guards. */
@Injectable()
export class SesionResolver {
  constructor(
    private readonly jwt: JwtService,
    private readonly auth: AuthService,
  ) {}

  async resolver(req: RequestAutenticado): Promise<UsuarioAutenticado> {
    if (req.usuario) return req.usuario;
    const token = tokenDeRequest(req);
    if (!token) throw new UnauthorizedException("Debes iniciar sesión.");
    let payload: PayloadSesion;
    try {
      payload = await this.jwt.verifyAsync<PayloadSesion>(token, { secret: jwtSecret() });
    } catch {
      throw new UnauthorizedException("Tu sesión expiró. Inicia sesión de nuevo.");
    }
    // Aunque la firma sea válida, el contenido se valida: un `sub` que no sea un UUID llegaba a Prisma y daba 500.
    if (!payloadValido(payload)) throw new UnauthorizedException("Tu sesión ya no es válida. Inicia sesión de nuevo.");
    const usuario = await this.auth.usuarioDeSesion(payload.sub, payload.tv ?? 0);
    if (!usuario) throw new UnauthorizedException("Tu sesión ya no es válida. Inicia sesión de nuevo.");
    req.usuario = usuario;
    return usuario;
  }
}

/**
 * Exige sesión válida; si el usuario tiene la clave inicial pendiente de
 * cambio, solo deja pasar a rutas marcadas con `@PermitirPasswordPendiente()`.
 * Si la ruta tiene `@Roles(...)`, exige además uno de esos roles.
 */
@Injectable()
export class AutenticadoGuard implements CanActivate {
  constructor(
    private readonly sesion: SesionResolver,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<RequestAutenticado>();
    const usuario = await this.sesion.resolver(req);
    const permitirPendiente = this.reflector.getAllAndOverride<boolean>(PERMITIR_PASSWORD_PENDIENTE, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (usuario.debeCambiarPassword && !permitirPendiente) throw new ForbiddenException(MENSAJE_DEBE_CAMBIAR);
    const roles = this.reflector.getAllAndOverride<RolUsuario[] | undefined>(ROLES_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (roles?.length && !roles.includes(usuario.rol)) {
      throw new ForbiddenException("No tienes permisos para esta acción.");
    }
    return true;
  }
}

/** ¿Puede este usuario modificar datos de este campo? */
export function puedeEditarCampo(u: UsuarioAutenticado, campoCodigo: string): boolean {
  switch (u.rol) {
    case "admin":
    case "general":
      return true;
    case "admin_campo":
      return u.camposAsignados.includes(campoCodigo);
    default:
      return false;
  }
}
