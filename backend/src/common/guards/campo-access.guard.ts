import { CanActivate, ExecutionContext, Injectable, Logger } from "@nestjs/common";

/**
 * Aísla el multi-tenant: cada request a `/campos/:campoId/...` debe pertenecer a
 * un campo al que el usuario autenticado tiene acceso (tabla `usuarios_campos`).
 *
 * Fase 1: no hay login, así que deja pasar todo pero deja el punto de control
 * hecho. Fase 2: leer el JWT, cargar los `campo_id` del usuario, y rechazar si
 * `params.campoId` no está entre ellos. **El filtro va SIEMPRE en el backend.**
 */
@Injectable()
export class CampoAccessGuard implements CanActivate {
  private readonly log = new Logger(CampoAccessGuard.name);

  canActivate(ctx: ExecutionContext): boolean {
    const req = ctx.switchToHttp().getRequest<{ params: Record<string, string> }>();
    const campoId = req.params.campoId;
    // TODO Fase 2: validar campoId contra los campos del usuario del JWT.
    this.log.debug(`acceso a campo ${campoId} (sin validar — Fase 1)`);
    return true;
  }
}
