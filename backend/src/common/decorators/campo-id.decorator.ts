import { createParamDecorator, ExecutionContext } from "@nestjs/common";

/**
 * Devuelve el `campoId` de la ruta (`/campos/:campoId/...`).
 *
 * Fase 2: el `CampoAccessGuard` valida que el usuario autenticado tenga acceso
 * a ese campo antes de que el handler lo reciba.
 */
export const CampoId = createParamDecorator((_data: unknown, ctx: ExecutionContext): string => {
  const req = ctx.switchToHttp().getRequest<{ params: Record<string, string> }>();
  return req.params.campoId;
});
