import { Injectable, UnauthorizedException } from "@nestjs/common";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";
import { AuthService, type UsuarioAutenticado } from "./auth.service";

interface JwtPayload {
  sub: string;
  email: string;
}

/**
 * Valida el Bearer token y adjunta el usuario en `request.user`. Requiere
 * `JWT_SECRET` real (no el placeholder de `.env.example`) — ver
 * `AuthModule` (rechaza arrancar con auth exigida y el secreto por
 * defecto).
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private readonly auth: AuthService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: process.env.JWT_SECRET ?? "cambiar-en-produccion",
    });
  }

  async validate(payload: JwtPayload): Promise<UsuarioAutenticado> {
    const usuario = await this.auth.usuarioActivoPorId(payload.sub);
    if (!usuario) throw new UnauthorizedException("Usuario inactivo o inexistente.");
    return usuario;
  }
}
