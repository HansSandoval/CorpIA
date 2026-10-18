import { Body, Controller, Get, HttpCode, Post, Req, Res, UseGuards } from "@nestjs/common";
import { Throttle } from "@nestjs/throttler";
import type { Request, Response } from "express";
import { AuthService, aPublico, type Sesion, type UsuarioAutenticado } from "./auth.service";
import { CambiarPasswordDto, LoginDto, OlvidePasswordDto, RestablecerPasswordDto } from "./dto/login.dto";
import { AutenticadoGuard, PermitirPasswordPendiente, UsuarioActual } from "./guards";
import { COOKIE_SESION, opcionesCookie } from "./sesion";
import { ipDe } from "../auditoria/auditoria.service";
import type { LoginResultado } from "../contracts";

// Límites por IP en las rutas sensibles (además del bloqueo por cuenta tras 5 fallos).
const LIMITE_LOGIN = { default: { limit: Number(process.env.LOGIN_LIMITE_POR_MINUTO ?? 10), ttl: 60_000 } };
// «Olvidé mi contraseña» MANDA un correo: es la ruta que se podría usar para inundar un buzón, por eso es estricta.
const LIMITE_RECUPERACION = {
  default: { limit: Number(process.env.RECUPERACION_LIMITE_15MIN ?? 5), ttl: 15 * 60_000 },
};
// Elegir la contraseña con un enlace NO manda nada y el enlace es un secreto de 256 bits de un solo uso
// (adivinarlo es imposible), así que el límite es holgado: cuando un administrador da de alta a todo un
// equipo, varias personas eligen su contraseña desde la misma oficina (la misma IP) casi a la vez.
const LIMITE_RESTABLECER = {
  default: { limit: Number(process.env.RESTABLECER_LIMITE_15MIN ?? 120), ttl: 15 * 60_000 },
};

@Controller("auth")
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  private responder(res: Response, s: Sesion): LoginResultado {
    res.cookie(COOKIE_SESION, s.token, opcionesCookie());
    return { expiraEn: s.expiraEn, usuario: s.usuario };
  }

  @Post("login")
  @HttpCode(200)
  @Throttle(LIMITE_LOGIN)
  async login(@Body() body: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.responder(res, await this.auth.login(body.email, body.password, { ip: ipDe(req) }));
  }

  @Post("logout")
  @HttpCode(204)
  @UseGuards(AutenticadoGuard)
  @PermitirPasswordPendiente()
  logout(@UsuarioActual() u: UsuarioAutenticado, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    this.auth.registrarLogout(u.id, { ip: ipDe(req) });
    const { maxAge: _maxAge, ...opts } = opcionesCookie();
    res.clearCookie(COOKIE_SESION, opts);
  }

  /** Quién soy. El frontend lo llama al cargar para saber si hay sesión y si debe cambiar la clave. */
  @Get("me")
  @UseGuards(AutenticadoGuard)
  @PermitirPasswordPendiente()
  me(@UsuarioActual() u: UsuarioAutenticado) {
    return aPublico(u);
  }

  @Post("cambiar-password")
  @HttpCode(200)
  @UseGuards(AutenticadoGuard)
  @PermitirPasswordPendiente()
  @Throttle(LIMITE_LOGIN)
  async cambiarPassword(
    @UsuarioActual() u: UsuarioAutenticado,
    @Body() body: CambiarPasswordDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    return this.responder(res, await this.auth.cambiarPassword(u.id, body.actual, body.nueva, { ip: ipDe(req) }));
  }

  /** Siempre responde lo mismo, exista o no el correo. */
  @Post("olvide-password")
  @HttpCode(200)
  @Throttle(LIMITE_RECUPERACION)
  async olvidePassword(@Body() body: OlvidePasswordDto, @Req() req: Request) {
    await this.auth.solicitarRecuperacion(body.email, { ip: ipDe(req) });
    return { mensaje: "Si el correo está registrado, te enviamos un enlace para restablecer la contraseña." };
  }

  @Post("restablecer-password")
  @HttpCode(200)
  @Throttle(LIMITE_RESTABLECER)
  async restablecer(@Body() body: RestablecerPasswordDto, @Req() req: Request) {
    await this.auth.restablecerPassword(body.token, body.nueva, { ip: ipDe(req) });
    return { mensaje: "Contraseña actualizada. Ya puedes iniciar sesión." };
  }
}
