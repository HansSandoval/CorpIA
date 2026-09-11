import { Injectable, Logger, UnauthorizedException } from "@nestjs/common";
import { JwtService } from "@nestjs/jwt";
import * as bcrypt from "bcrypt";
import { PrismaService } from "../prisma/prisma.service";
import type { LoginResultado, RolUsuario, UsuarioPublico } from "../contracts";

const BCRYPT_ROUNDS = 12;
// Hash dummy para comparar contra cuando el email no existe — bcrypt.compare
// tarda lo mismo exista o no el usuario, así no se puede enumerar cuentas
// midiendo el tiempo de respuesta del login.
const HASH_DUMMY = "$2b$12$C6UzMDM.H6dfI/f/IKcEeO2q6q6q6q6q6q6q6q6q6q6q6q6q6q6q6";

export interface UsuarioAutenticado {
  id: string;
  nombre: string;
  email: string;
  activo: boolean;
}

@Injectable()
export class AuthService {
  private readonly log = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  async hashPassword(password: string): Promise<string> {
    return bcrypt.hash(password, BCRYPT_ROUNDS);
  }

  /** null si el email no existe, la clave no matchea, o el usuario está inactivo. */
  async validarCredenciales(email: string, password: string): Promise<UsuarioAutenticado | null> {
    const usuario = await this.prisma.usuario.findUnique({ where: { email: email.toLowerCase() } });
    const hash = usuario?.passwordHash ?? HASH_DUMMY;
    const ok = await bcrypt.compare(password, hash);
    if (!usuario || !ok || !usuario.activo) return null;
    return { id: usuario.id, nombre: usuario.nombre, email: usuario.email, activo: usuario.activo };
  }

  async usuarioActivoPorId(id: string): Promise<UsuarioAutenticado | null> {
    const usuario = await this.prisma.usuario.findUnique({ where: { id } });
    if (!usuario || !usuario.activo) return null;
    return { id: usuario.id, nombre: usuario.nombre, email: usuario.email, activo: usuario.activo };
  }

  /** Rol del usuario en un campo, dado el UUID del campo (no el código). */
  async rolEnCampo(usuarioId: string, campoUuid: string): Promise<RolUsuario | null> {
    const fila = await this.prisma.usuarioCampo.findUnique({
      where: { usuarioId_campoId: { usuarioId, campoId: campoUuid } },
    });
    return (fila?.rol as RolUsuario) ?? null;
  }

  async camposDeUsuario(usuarioId: string): Promise<{ campoId: string; rol: RolUsuario }[]> {
    const filas = await this.prisma.usuarioCampo.findMany({
      where: { usuarioId },
      include: { campo: { select: { codigo: true } } },
    });
    return filas.map((f) => ({ campoId: f.campo.codigo, rol: f.rol as RolUsuario }));
  }

  async emitirToken(usuario: UsuarioAutenticado): Promise<LoginResultado> {
    const expiresIn = process.env.JWT_EXPIRES_IN ?? "8h";
    const accessToken = await this.jwt.signAsync(
      { sub: usuario.id, email: usuario.email },
      { expiresIn },
    );
    const campos = await this.camposDeUsuario(usuario.id);
    const usuarioPublico: UsuarioPublico = {
      id: usuario.id,
      nombre: usuario.nombre,
      email: usuario.email,
      campos,
    };
    return {
      accessToken,
      expiraEn: expiraEnIso(expiresIn),
      usuario: usuarioPublico,
    };
  }

  async login(email: string, password: string): Promise<LoginResultado> {
    const usuario = await this.validarCredenciales(email, password);
    if (!usuario) {
      // Un solo mensaje genérico para ambos casos (no existe / clave mala) —
      // no darle a un atacante pistas de cuáles emails existen.
      this.log.warn(`Login fallido para ${email}`);
      throw new UnauthorizedException("Email o contraseña incorrectos.");
    }
    return this.emitirToken(usuario);
  }
}

/** `"8h" | "30m" | "3600s"` -> ISO de cuándo expira, desde ahora. Formato simple, no cron. */
function expiraEnIso(expiresIn: string): string {
  const m = /^(\d+)([smhd])$/.exec(expiresIn.trim());
  const segundosPorUnidad: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 };
  const segundos = m ? Number(m[1]) * segundosPorUnidad[m[2]] : 8 * 3600;
  return new Date(Date.now() + segundos * 1000).toISOString();
}
