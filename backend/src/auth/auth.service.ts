import { BadRequestException, Injectable, Logger, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import * as bcrypt from "bcrypt";
import { createHash, randomBytes } from "node:crypto";
import { PrismaService } from "../prisma/prisma.service";
import { AuditoriaService } from "../auditoria/auditoria.service";
import { CorreoService } from "../correo/correo.service";
import { problemasPassword } from "./politica-password";
import type { RolUsuario, UsuarioPublico } from "../contracts";

export const BCRYPT_ROUNDS = 12;
// Hash contra el que se compara cuando el email no existe: el login tarda lo
// mismo exista o no la cuenta (no se pueden enumerar correos midiendo tiempos).
const HASH_DUMMY = "$2b$12$C6UzMDM.H6dfI/f/IKcEeO2q6q6q6q6q6q6q6q6q6q6q6q6q6q6q6";

const MAX_INTENTOS = 5;
const MINUTOS_BLOQUEO = 15;
export const MINUTOS_TOKEN_RECUPERACION = 30;
/** Vigencia del enlace con el que una cuenta nueva (o restablecida por un admin) elige su contraseña. */
export const HORAS_INVITACION = 72;
const MAX_TOKENS_RECUPERACION_POR_HORA = 3;
const MENSAJE_LOGIN = "Correo o contraseña incorrectos, o cuenta bloqueada temporalmente.";

export interface UsuarioAutenticado {
  id: string;
  nombre: string;
  email: string;
  rol: RolUsuario;
  debeCambiarPassword: boolean;
  /** Códigos de campo editables por un `admin_campo`. */
  camposAsignados: string[];
}

export interface Sesion {
  token: string;
  expiraEn: string;
  usuario: UsuarioPublico;
}

interface Contexto {
  ip?: string | null;
}

const incluirCampos = { campos: { select: { campo: { select: { codigo: true } } } } } as const;

type UsuarioConCampos = {
  id: string;
  nombre: string;
  email: string;
  rol: string;
  activo: boolean;
  debeCambiarPassword: boolean;
  tokenVersion: number;
  campos: { campo: { codigo: string } }[];
};

function aAutenticado(u: UsuarioConCampos): UsuarioAutenticado {
  return {
    id: u.id,
    nombre: u.nombre,
    email: u.email,
    rol: u.rol as RolUsuario,
    debeCambiarPassword: u.debeCambiarPassword,
    camposAsignados: u.campos.map((c) => c.campo.codigo),
  };
}

export function aPublico(u: UsuarioAutenticado): UsuarioPublico {
  return {
    id: u.id,
    nombre: u.nombre,
    email: u.email,
    rol: u.rol,
    camposAsignados: u.camposAsignados,
    debeCambiarPassword: u.debeCambiarPassword,
  };
}

export const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

@Injectable()
export class AuthService {
  private readonly log = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly auditoria: AuditoriaService,
    private readonly correo: CorreoService,
  ) {}

  hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, BCRYPT_ROUNDS);
  }

  /** Usuario de una sesión válida: activo y con la misma versión de token (si no, la sesión fue revocada). */
  async usuarioDeSesion(id: string, tokenVersion: number): Promise<UsuarioAutenticado | null> {
    const u = await this.prisma.usuario.findUnique({ where: { id }, include: incluirCampos });
    if (!u || !u.activo || u.tokenVersion !== tokenVersion) return null;
    return aAutenticado(u);
  }

  private async emitirSesion(u: UsuarioConCampos): Promise<Sesion> {
    const expiresIn = process.env.JWT_EXPIRES_IN ?? "8h";
    const token = await this.jwt.signAsync({ sub: u.id, tv: u.tokenVersion }, { expiresIn });
    return { token, expiraEn: expiraEnIso(expiresIn), usuario: aPublico(aAutenticado(u)) };
  }

  async login(emailBruto: string, password: string, ctx: Contexto): Promise<Sesion> {
    const email = emailBruto.trim().toLowerCase();
    const u = await this.prisma.usuario.findUnique({ where: { email }, include: incluirCampos });
    const ok = await bcrypt.compare(password, u?.passwordHash ?? HASH_DUMMY);
    const bloqueado = !!u?.bloqueadoHasta && u.bloqueadoHasta > new Date();

    if (!u || !u.activo || bloqueado || !ok) {
      if (u && u.activo && !bloqueado && !ok) {
        // Incremento atómico en la base (con intentos en paralelo, leer y
        // escribir el contador perdería cuentas).
        const tras = await this.prisma.usuario.update({
          where: { id: u.id },
          data: { intentosFallidos: { increment: 1 } },
          select: { intentosFallidos: true },
        });
        if (tras.intentosFallidos >= MAX_INTENTOS) {
          await this.prisma.usuario.update({
            where: { id: u.id },
            data: { intentosFallidos: 0, bloqueadoHasta: new Date(Date.now() + MINUTOS_BLOQUEO * 60_000) },
          });
          this.auditoria.registrar({ usuarioId: u.id, accion: "cuenta_bloqueada", ip: ctx.ip, detalle: { minutos: MINUTOS_BLOQUEO } });
        }
      }
      this.auditoria.registrar({ usuarioId: u?.id, accion: "login_fallido", ip: ctx.ip, detalle: { email } });
      throw new UnauthorizedException(MENSAJE_LOGIN);
    }

    const actualizado = await this.prisma.usuario.update({
      where: { id: u.id },
      data: { intentosFallidos: 0, bloqueadoHasta: null, ultimoAcceso: new Date() },
      include: incluirCampos,
    });
    this.auditoria.registrar({ usuarioId: u.id, accion: "login", ip: ctx.ip });
    return this.emitirSesion(actualizado);
  }

  /** Cambia la clave del usuario logueado. Revoca sus otras sesiones y devuelve una nueva. */
  async cambiarPassword(usuarioId: string, actual: string, nueva: string, ctx: Contexto): Promise<Sesion> {
    const u = await this.prisma.usuario.findUnique({ where: { id: usuarioId } });
    if (!u || !u.activo) throw new UnauthorizedException("Sesión inválida.");
    if (!(await bcrypt.compare(actual, u.passwordHash))) {
      throw new BadRequestException("La contraseña actual no es correcta.");
    }
    const problemas = problemasPassword(nueva, u.email);
    // `actual` ya se verificó contra el hash: comparar texto evita un bcrypt extra (costoso).
    if (nueva === actual) problemas.push("Debe ser distinta de la actual.");
    if (problemas.length) throw new BadRequestException(problemas);

    const actualizado = await this.prisma.usuario.update({
      where: { id: u.id },
      data: {
        passwordHash: await this.hashPassword(nueva),
        debeCambiarPassword: false,
        passwordActualizadaEn: new Date(),
        tokenVersion: { increment: 1 },
      },
      include: incluirCampos,
    });
    this.auditoria.registrar({ usuarioId: u.id, accion: "password_cambiada", ip: ctx.ip });
    return this.emitirSesion(actualizado);
  }

  /**
   * "Olvidé mi contraseña". Responde igual exista o no el correo (no delata
   * cuentas). Si existe y está activo, envía un enlace de un solo uso.
   */
  async solicitarRecuperacion(emailBruto: string, ctx: Contexto): Promise<void> {
    const email = emailBruto.trim().toLowerCase();
    const u = await this.prisma.usuario.findUnique({ where: { email } });
    if (!u || !u.activo) {
      this.auditoria.registrar({ accion: "recuperacion_email_desconocido", ip: ctx.ip, detalle: { email } });
      return;
    }
    const recientes = await this.prisma.tokenRecuperacion.count({
      where: { usuarioId: u.id, creadoEn: { gt: new Date(Date.now() - 3600_000) } },
    });
    if (recientes >= MAX_TOKENS_RECUPERACION_POR_HORA) {
      this.log.warn(`Recuperación limitada para ${email} (${recientes} en la última hora)`);
      return;
    }
    const token = randomBytes(32).toString("base64url");
    await this.prisma.$transaction([
      // Un enlace nuevo invalida los anteriores sin usar.
      this.prisma.tokenRecuperacion.updateMany({
        where: { usuarioId: u.id, usadoEn: null },
        data: { usadoEn: new Date() },
      }),
      this.prisma.tokenRecuperacion.create({
        data: {
          usuarioId: u.id,
          tokenHash: sha256(token),
          expiraEn: new Date(Date.now() + MINUTOS_TOKEN_RECUPERACION * 60_000),
          ip: ctx.ip?.slice(0, 64) ?? null,
        },
      }),
    ]);
    this.auditoria.registrar({ usuarioId: u.id, accion: "recuperacion_solicitada", ip: ctx.ip });
    await this.correo.recuperacion(u.email, u.nombre, token, MINUTOS_TOKEN_RECUPERACION);
  }

  /**
   * Enlace de un solo uso para que la persona ponga SU contraseña (cuenta nueva o restablecida por
   * un admin). Invalida los enlaces anteriores sin usar. Devuelve el token en claro: solo se guarda
   * su huella, así que esta es la única vez que existe.
   */
  async emitirInvitacion(usuarioId: string, ip?: string | null): Promise<{ token: string; horas: number }> {
    const token = randomBytes(32).toString("base64url");
    await this.prisma.$transaction([
      this.prisma.tokenRecuperacion.updateMany({ where: { usuarioId, usadoEn: null }, data: { usadoEn: new Date() } }),
      this.prisma.tokenRecuperacion.create({
        data: {
          usuarioId,
          tokenHash: sha256(token),
          expiraEn: new Date(Date.now() + HORAS_INVITACION * 3600_000),
          ip: ip?.slice(0, 64) ?? null,
        },
      }),
    ]);
    return { token, horas: HORAS_INVITACION };
  }

  async restablecerPassword(token: string, nueva: string, ctx: Contexto): Promise<void> {
    const fila = await this.prisma.tokenRecuperacion.findUnique({
      where: { tokenHash: sha256(token) },
      include: { usuario: true },
    });
    if (!fila || fila.usadoEn || fila.expiraEn < new Date() || !fila.usuario.activo) {
      throw new BadRequestException("El enlace no es válido o ya venció. Solicita uno nuevo.");
    }
    const problemas = problemasPassword(nueva, fila.usuario.email);
    if (problemas.length) throw new BadRequestException(problemas);

    // Marcar el token como usado de forma condicional: si dos requests llegan a
    // la vez con el mismo enlace, solo una lo consume.
    const consumido = await this.prisma.tokenRecuperacion.updateMany({
      where: { id: fila.id, usadoEn: null },
      data: { usadoEn: new Date() },
    });
    if (consumido.count === 0) throw new BadRequestException("El enlace ya fue usado.");

    await this.prisma.usuario.update({
      where: { id: fila.usuarioId },
      data: {
        passwordHash: await this.hashPassword(nueva),
        debeCambiarPassword: false,
        passwordActualizadaEn: new Date(),
        intentosFallidos: 0,
        bloqueadoHasta: null,
        tokenVersion: { increment: 1 },
      },
    });
    this.auditoria.registrar({ usuarioId: fila.usuarioId, accion: "password_restablecida", ip: ctx.ip });
  }

  registrarLogout(usuarioId: string, ctx: Contexto): void {
    this.auditoria.registrar({ usuarioId, accion: "logout", ip: ctx.ip });
  }
}

/** `"8h" | "30m" | "3600s"` -> ISO de cuándo expira, desde ahora. */
export function expiraEnIso(expiresIn: string): string {
  return new Date(Date.now() + segundosDe(expiresIn) * 1000).toISOString();
}

export function segundosDe(expiresIn: string): number {
  const m = /^(\d+)([smhd])$/.exec(expiresIn.trim());
  const porUnidad: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 };
  return m ? Number(m[1]) * porUnidad[m[2]] : 8 * 3600;
}
