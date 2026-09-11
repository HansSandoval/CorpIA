import { Injectable } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";

/** `@UseGuards(JwtAuthGuard)` en cualquier ruta que deba exigir login. Delega en `JwtStrategy`. */
@Injectable()
export class JwtAuthGuard extends AuthGuard("jwt") {}
