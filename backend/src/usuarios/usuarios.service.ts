import { BadRequestException, ConflictException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { AuditoriaService } from "../auditoria/auditoria.service";
import { CorreoService } from "../correo/correo.service";
import { AuthService, type UsuarioAutenticado } from "../auth/auth.service";
import { randomBytes } from "node:crypto";
import { type RolUsuario, type UsuarioAdmin, type UsuarioConInvitacion } from "../contracts";
import type { UsuarioCrearDto, UsuarioEditarDto } from "./usuarios.dto";

const incluir = { campos: { select: { campo: { select: { codigo: true } } } } } as const;
type Fila = Prisma.UsuarioGetPayload<{ include: typeof incluir }>;

function aAdmin(u: Fila): UsuarioAdmin {
  return {
    id: u.id,
    nombre: u.nombre,
    email: u.email,
    rol: u.rol as RolUsuario,
    camposAsignados: u.campos.map((c) => c.campo.codigo),
    debeCambiarPassword: u.debeCambiarPassword,
    activo: u.activo,
    bloqueado: !!u.bloqueadoHasta && u.bloqueadoHasta > new Date(),
    ultimoAcceso: u.ultimoAcceso?.toISOString() ?? null,
    creadoEn: u.creadoEn.toISOString(),
  };
}

export interface CtxAdmin {
  actor: UsuarioAutenticado;
  ip: string | null;
}

const esDuplicado = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

/** Gestión de usuarios — solo rol `admin` (lo exige el controlador). */
@Injectable()
export class UsuariosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: AuthService,
    private readonly auditoria: AuditoriaService,
    private readonly correo: CorreoService,
  ) {}

  async listar(): Promise<UsuarioAdmin[]> {
    const filas = await this.prisma.usuario.findMany({
      include: incluir,
      orderBy: [{ activo: "desc" }, { nombre: "asc" }],
    });
    return filas.map(aAdmin);
  }

  async camposDisponibles(): Promise<{ id: string; nombre: string }[]> {
    const filas = await this.prisma.campo.findMany({ orderBy: { nombre: "asc" }, select: { codigo: true, nombre: true } });
    return filas.map((c) => ({ id: c.codigo, nombre: c.nombre }));
  }

  /** Códigos de campo -> UUIDs; 400 si alguno no existe. */
  private async uuidsDeCampos(codigos: string[]): Promise<string[]> {
    const unicos = [...new Set(codigos)];
    if (!unicos.length) return [];
    const filas = await this.prisma.campo.findMany({
      where: { codigo: { in: unicos } },
      select: { id: true, codigo: true },
    });
    const faltan = unicos.filter((c) => !filas.some((f) => f.codigo === c));
    if (faltan.length) throw new BadRequestException(`Campos inexistentes: ${faltan.join(", ")}`);
    return filas.map((f) => f.id);
  }

  private validarCampos(rol: RolUsuario, campos: string[]) {
    if (rol === "admin_campo" && campos.length === 0) {
      throw new BadRequestException("Un administrador de campo debe tener al menos un campo asignado.");
    }
  }

  async crear(dto: UsuarioCrearDto, ctx: CtxAdmin): Promise<UsuarioConInvitacion> {
    const email = dto.email.trim().toLowerCase();
    const campos = dto.rol === "admin_campo" ? dto.camposAsignados ?? [] : [];
    this.validarCampos(dto.rol, campos);
    const campoIds = await this.uuidsDeCampos(campos);
    let creado: Fila;
    try {
      creado = await this.prisma.usuario.create({
        data: {
          nombre: dto.nombre.trim(),
          email,
          rol: dto.rol,
          // Nadie conoce esta clave: la persona elige la suya con el enlace de invitación.
          passwordHash: await this.auth.hashPassword(claveDescartable()),
          debeCambiarPassword: true,
          creadoPorId: ctx.actor.id,
          campos: { create: campoIds.map((campoId) => ({ campoId })) },
        },
        include: incluir,
      });
    } catch (e) {
      if (esDuplicado(e)) throw new ConflictException("Ya existe un usuario con ese correo.");
      throw e;
    }
    this.auditoria.registrar({
      usuarioId: ctx.actor.id,
      accion: "usuario_creado",
      ip: ctx.ip,
      detalle: { usuario: email, rol: dto.rol, campos },
    });
    return { ...aAdmin(creado), ...(await this.invitar(creado.id, email, creado.nombre, ctx)) };
  }

  /** Emite el enlace y lo manda por correo; si el correo no sale, devuelve el enlace para entregarlo a mano. */
  private async invitar(id: string, email: string, nombre: string, ctx: CtxAdmin) {
    const { token, horas } = await this.auth.emitirInvitacion(id, ctx.ip);
    const correoEnviado = await this.correo.invitacion(email, nombre, token, horas);
    return {
      correoEnviado,
      horasEnlace: horas,
      ...(correoEnviado ? {} : { enlaceInvitacion: this.correo.urlInvitacion(token) }),
    };
  }

  private async obtener(id: string): Promise<Fila> {
    const u = await this.prisma.usuario.findUnique({ where: { id }, include: incluir });
    if (!u) throw new NotFoundException("Usuario no encontrado.");
    return u;
  }

  /** Nunca dejar el sistema sin un admin activo. */
  private async asegurarOtroAdmin(excluirId: string) {
    const otros = await this.prisma.usuario.count({ where: { rol: "admin", activo: true, id: { not: excluirId } } });
    if (otros === 0) throw new BadRequestException("Debe quedar al menos un administrador activo.");
  }

  async editar(id: string, dto: UsuarioEditarDto, ctx: CtxAdmin): Promise<UsuarioAdmin> {
    const actual = await this.obtener(id);
    const rol = dto.rol ?? (actual.rol as RolUsuario);
    if (id === ctx.actor.id && ((dto.rol && dto.rol !== actual.rol) || dto.activo === false)) {
      throw new BadRequestException("No puedes cambiar tu propio rol ni desactivarte.");
    }
    const pierdeAdmin = actual.rol === "admin" && actual.activo && (rol !== "admin" || dto.activo === false);
    if (pierdeAdmin) await this.asegurarOtroAdmin(id);

    const camposActuales = actual.campos.map((c) => c.campo.codigo);
    const campos = rol === "admin_campo" ? dto.camposAsignados ?? camposActuales : [];
    this.validarCampos(rol, campos);
    const campoIds = await this.uuidsDeCampos(campos);

    const cambiaPermisos =
      rol !== actual.rol ||
      (dto.activo !== undefined && dto.activo !== actual.activo) ||
      [...campos].sort().join() !== [...camposActuales].sort().join();

    let u: Fila;
    try {
      u = await this.prisma.$transaction(async (tx) => {
        await tx.usuarioCampo.deleteMany({ where: { usuarioId: id } });
        return tx.usuario.update({
          where: { id },
          data: {
            nombre: dto.nombre?.trim(),
            email: dto.email?.trim().toLowerCase(),
            rol,
            activo: dto.activo,
            // Cambió lo que puede hacer: sus sesiones abiertas se invalidan.
            tokenVersion: cambiaPermisos ? { increment: 1 } : undefined,
            campos: { create: campoIds.map((campoId) => ({ campoId })) },
          },
          include: incluir,
        });
      });
    } catch (e) {
      if (esDuplicado(e)) throw new ConflictException("Ya existe un usuario con ese correo.");
      throw e;
    }
    this.auditoria.registrar({
      usuarioId: ctx.actor.id,
      accion: dto.activo === false ? "usuario_desactivado" : "usuario_editado",
      ip: ctx.ip,
      detalle: { usuario: u.email, cambios: { ...dto } },
    });
    return aAdmin(u);
  }

  /** Invalida su clave actual, desbloquea, cierra sus sesiones y le manda un enlace para elegir una nueva. */
  async restablecerPassword(id: string, ctx: CtxAdmin): Promise<UsuarioConInvitacion> {
    await this.obtener(id);
    const u = await this.prisma.usuario.update({
      where: { id },
      data: {
        passwordHash: await this.auth.hashPassword(claveDescartable()),
        debeCambiarPassword: true,
        intentosFallidos: 0,
        bloqueadoHasta: null,
        tokenVersion: { increment: 1 },
      },
      include: incluir,
    });
    this.auditoria.registrar({
      usuarioId: ctx.actor.id,
      accion: "usuario_password_restablecida",
      ip: ctx.ip,
      detalle: { usuario: u.email },
    });
    return { ...aAdmin(u), ...(await this.invitar(u.id, u.email, u.nombre, ctx)) };
  }

  /** Correo de prueba al propio admin: comprueba que el SMTP está bien configurado. */
  async probarCorreo(actor: { email: string }): Promise<{ enviado: boolean; smtpConfigurado: boolean }> {
    const enviado = await this.correo.prueba(actor.email);
    return { enviado, smtpConfigurado: this.correo.smtpConfigurado };
  }

  /** Baja lógica: el historial (registros, auditoría) queda intacto. */
  desactivar(id: string, ctx: CtxAdmin): Promise<UsuarioAdmin> {
    return this.editar(id, { activo: false }, ctx);
  }
}

/** Clave aleatoria que nadie conoce (ni se muestra ni se envía): deja la cuenta sin acceso hasta que se use el enlace. */
function claveDescartable(): string {
  return randomBytes(24).toString("base64url");
}
