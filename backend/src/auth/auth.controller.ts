import { Body, Controller, Get, HttpCode, Post, UseGuards } from "@nestjs/common";
import { AuthService } from "./auth.service";
import { LoginDto } from "./dto/login.dto";
import { JwtAuthGuard } from "./jwt-auth.guard";
import { CurrentUsuario } from "./current-usuario.decorator";
import type { UsuarioAutenticado } from "./auth.service";

@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post("login")
  @HttpCode(200)
  login(@Body() body: LoginDto) {
    return this.auth.login(body.email, body.password);
  }

  /** Sanity check de que el token sirve — devuelve quién soy y a qué campos tengo acceso. */
  @Get("me")
  @UseGuards(JwtAuthGuard)
  async me(@CurrentUsuario() usuario: UsuarioAutenticado) {
    const campos = await this.auth.camposDeUsuario(usuario.id);
    return { id: usuario.id, nombre: usuario.nombre, email: usuario.email, campos };
  }
}
