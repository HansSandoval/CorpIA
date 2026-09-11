import { createParamDecorator, ExecutionContext } from "@nestjs/common";
import type { UsuarioAutenticado } from "./auth.service";

/** El usuario que dejó `JwtAuthGuard`/`JwtStrategy` en `request.user`. Usar solo detrás de `JwtAuthGuard`. */
export const CurrentUsuario = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): UsuarioAutenticado => {
    const req = ctx.switchToHttp().getRequest<{ user: UsuarioAutenticado }>();
    return req.user;
  },
);
