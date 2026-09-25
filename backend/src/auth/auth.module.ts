import { Global, Logger, Module, OnModuleInit } from "@nestjs/common";
import { JwtModule } from "@nestjs/jwt";
import { AuthService } from "./auth.service";
import { AuthController } from "./auth.controller";
import { AutenticadoGuard, SesionResolver } from "./guards";
import { jwtSecret } from "./sesion";

/**
 * Login por correo/clave (bcrypt), sesión JWT en cookie httpOnly, rol global
 * por usuario (admin / general / admin_campo / auditor). Auth SIEMPRE exigida:
 * toda ruta de datos pasa por `CampoAccessGuard` o `AutenticadoGuard`.
 * `@Global()` para que esos guards se inyecten en cualquier módulo.
 */
@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      useFactory: () => ({
        secret: jwtSecret(),
        signOptions: { expiresIn: process.env.JWT_EXPIRES_IN ?? "8h" },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, SesionResolver, AutenticadoGuard],
  exports: [AuthService, JwtModule, SesionResolver, AutenticadoGuard],
})
export class AuthModule implements OnModuleInit {
  onModuleInit() {
    jwtSecret(); // falla al arrancar en producción si el secreto no es real
    new Logger(AuthModule.name).log("Autenticación exigida en todas las rutas de datos.");
  }
}
