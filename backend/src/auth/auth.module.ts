import { Global, Logger, Module, OnModuleInit } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { PassportModule } from "@nestjs/passport";
import { AuthService } from "./auth.service";
import { AuthController } from "./auth.controller";
import { JwtStrategy } from "./jwt.strategy";
import { JwtAuthGuard } from "./jwt-auth.guard";

const SECRET_PLACEHOLDER = "cambiar-en-produccion";

/**
 * Login por email/clave contra `usuarios` (bcrypt), JWT firmado con
 * `JWT_SECRET`, roles por campo vía `usuarios_campos` (admin/jefe/operador).
 *
 * `@Global()` para que `CampoAccessGuard` (y cualquier otro guard futuro) lo
 * inyecte sin que cada módulo (`planificacion`, `riego`, `clima`,
 * `programa-diario`, `campos`) tenga que importar `AuthModule` a mano —
 * mismo patrón que `DatosModule`.
 *
 * IMPORTANTE — no está exigido todavía en ninguna ruta existente: el
 * frontend no tiene pantalla de login, así que forzar JWT hoy dejaría la
 * app inusable para el único usuario que la está probando. `CampoAccessGuard`
 * solo lo exige si `AUTH_ENFORCE=true` en el entorno (default: no). Cuando
 * el frontend tenga login, se activa con esa variable — no hace falta tocar
 * código de nuevo.
 */
@Global()
@Module({
  imports: [
    PassportModule,
    JwtModule.registerAsync({
      useFactory: () => ({
        secret: process.env.JWT_SECRET ?? SECRET_PLACEHOLDER,
        signOptions: { expiresIn: process.env.JWT_EXPIRES_IN ?? "8h" },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy, JwtAuthGuard],
  exports: [AuthService, JwtModule, JwtAuthGuard],
})
export class AuthModule implements OnModuleInit {
  private readonly log = new Logger(AuthModule.name);

  onModuleInit() {
    const enforced = process.env.AUTH_ENFORCE === "true";
    const secret = process.env.JWT_SECRET ?? SECRET_PLACEHOLDER;
    if (enforced && secret === SECRET_PLACEHOLDER) {
      // Fail fast: nunca arrancar con auth "exigida" pero firmando con un
      // secreto público conocido (el que está en .env.example).
      throw new Error(
        "AUTH_ENFORCE=true pero JWT_SECRET sigue siendo el placeholder de .env.example. " +
          "Poné un secreto real y random en backend/.env antes de exigir auth.",
      );
    }
    this.log.log(enforced ? "Auth EXIGIDA (AUTH_ENFORCE=true)" : "Auth disponible pero no exigida (Fase 1)");
  }
}
