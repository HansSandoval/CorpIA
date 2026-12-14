/**
 * Prisma en memoria — solo las operaciones que usan auth, usuarios y
 * auditoría. `$queryRaw` falla a propósito: así los stores de datos
 * (plan, programa diario, riego) caen a su modo archivo en un DATA_DIR temporal.
 */
import { randomUUID } from "node:crypto";

export const CAMPO_UUID = "11111111-1111-1111-1111-111111111111";
export const CAMPO_CODIGO = "la-redonda";

interface Usuario {
  id: string;
  nombre: string;
  email: string;
  passwordHash: string;
  rol: string;
  activo: boolean;
  debeCambiarPassword: boolean;
  passwordActualizadaEn: Date | null;
  intentosFallidos: number;
  bloqueadoHasta: Date | null;
  tokenVersion: number;
  ultimoAcceso: Date | null;
  creadoPorId: string | null;
  creadoEn: Date;
}
interface Token {
  id: string;
  usuarioId: string;
  tokenHash: string;
  expiraEn: Date;
  usadoEn: Date | null;
  ip: string | null;
  creadoEn: Date;
}

type Where = Record<string, unknown>;

function aplicar<T extends object>(obj: T, data: Record<string, unknown>) {
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined || k === "campos") continue;
    if (v && typeof v === "object" && "increment" in (v as object)) {
      (obj as Record<string, unknown>)[k] = ((obj as Record<string, number>)[k] ?? 0) + (v as { increment: number }).increment;
    } else {
      (obj as Record<string, unknown>)[k] = v;
    }
  }
}

function coincide(obj: Record<string, unknown>, where: Where = {}): boolean {
  return Object.entries(where).every(([k, v]) => {
    if (v && typeof v === "object" && !(v instanceof Date)) {
      const c = v as Record<string, unknown>;
      if ("not" in c) return obj[k] !== c.not;
      if ("gt" in c) return (obj[k] as Date) > (c.gt as Date);
      if ("in" in c) return (c.in as unknown[]).includes(obj[k]);
    }
    return obj[k] === v;
  });
}

export class PrismaFalso {
  usuarios: Usuario[] = [];
  usuariosCampos: { usuarioId: string; campoId: string }[] = [];
  tokens: Token[] = [];
  bitacora: { accion: string; usuarioId: string | null }[] = [];
  campos = [{ id: CAMPO_UUID, codigo: CAMPO_CODIGO, nombre: "La Redonda" }];

  agregarUsuario(u: Partial<Usuario> & { email: string; passwordHash: string; rol: string }, campos: string[] = []) {
    const fila: Usuario = {
      id: randomUUID(),
      nombre: u.email.split("@")[0],
      activo: true,
      debeCambiarPassword: false,
      passwordActualizadaEn: null,
      intentosFallidos: 0,
      bloqueadoHasta: null,
      tokenVersion: 0,
      ultimoAcceso: null,
      creadoPorId: null,
      creadoEn: new Date(),
      ...u,
    };
    this.usuarios.push(fila);
    for (const codigo of campos) {
      const c = this.campos.find((x) => x.codigo === codigo)!;
      this.usuariosCampos.push({ usuarioId: fila.id, campoId: c.id });
    }
    return fila;
  }

  private conCampos = (u: Usuario) => ({
    ...u,
    campos: this.usuariosCampos
      .filter((uc) => uc.usuarioId === u.id)
      .map((uc) => ({ campo: { codigo: this.campos.find((c) => c.id === uc.campoId)!.codigo } })),
  });

  private buscarUsuario(where: Where) {
    return this.usuarios.find((u) => (where.id ? u.id === where.id : u.email === where.email)) ?? null;
  }

  usuario = {
    findUnique: async ({ where }: { where: Where }) => {
      const u = this.buscarUsuario(where);
      return u ? this.conCampos(u) : null;
    },
    findMany: async () => this.usuarios.map(this.conCampos),
    count: async ({ where }: { where: Where }) => this.usuarios.filter((u) => coincide(u as never, where)).length,
    create: async ({ data }: { data: Record<string, unknown> }) => {
      if (this.usuarios.some((u) => u.email === data.email)) {
        const { Prisma } = await import("@prisma/client");
        throw new Prisma.PrismaClientKnownRequestError("dup", { code: "P2002", clientVersion: "x" });
      }
      const u = this.agregarUsuario(data as never);
      const crear = (data.campos as { create: { campoId: string }[] } | undefined)?.create ?? [];
      for (const c of crear) this.usuariosCampos.push({ usuarioId: u.id, campoId: c.campoId });
      return this.conCampos(u);
    },
    update: async ({ where, data }: { where: Where; data: Record<string, unknown> }) => {
      const u = this.buscarUsuario(where);
      if (!u) throw new Error("no existe");
      aplicar(u, data);
      const crear = (data.campos as { create: { campoId: string }[] } | undefined)?.create ?? [];
      for (const c of crear) this.usuariosCampos.push({ usuarioId: u.id, campoId: c.campoId });
      return this.conCampos(u);
    },
  };

  usuarioCampo = {
    deleteMany: async ({ where }: { where: { usuarioId: string } }) => {
      this.usuariosCampos = this.usuariosCampos.filter((uc) => uc.usuarioId !== where.usuarioId);
      return { count: 0 };
    },
  };

  campo = {
    findUnique: async ({ where }: { where: { codigo: string } }) => this.campos.find((c) => c.codigo === where.codigo) ?? null,
    findMany: async ({ where }: { where?: { codigo?: { in: string[] } } } = {}) =>
      this.campos.filter((c) => !where?.codigo || where.codigo.in.includes(c.codigo)),
  };

  tokenRecuperacion = {
    count: async ({ where }: { where: Where }) => this.tokens.filter((t) => coincide(t as never, where)).length,
    updateMany: async ({ where, data }: { where: Where; data: Record<string, unknown> }) => {
      const filas = this.tokens.filter((t) => coincide(t as never, where));
      filas.forEach((t) => aplicar(t, data));
      return { count: filas.length };
    },
    create: async ({ data }: { data: Omit<Token, "id" | "creadoEn" | "usadoEn"> }) => {
      const t: Token = { id: randomUUID(), creadoEn: new Date(), usadoEn: null, ...data } as Token;
      this.tokens.push(t);
      return t;
    },
    findUnique: async ({ where }: { where: { tokenHash: string } }) => {
      const t = this.tokens.find((x) => x.tokenHash === where.tokenHash);
      return t ? { ...t, usuario: this.usuarios.find((u) => u.id === t.usuarioId)! } : null;
    },
  };

  auditoria = {
    create: async ({ data }: { data: { accion: string; usuarioId: string | null } }) => {
      this.bitacora.push({ accion: data.accion, usuarioId: data.usuarioId });
      return data;
    },
    findMany: async () => [],
  };

  turnos = new Map<string, { datos: unknown; actualizadoPor: string | null; actualizadoEn: Date }>();
  historialTurnos: { datos: unknown; guardadoEn: Date }[] = [];
  turnosCampoHistorial = {
    create: async ({ data }: { data: { datos: unknown; guardadoEn: Date } }) => {
      this.historialTurnos.push(data);
      return data;
    },
  };
  turnosCampo = {
    findUnique: async ({ where }: { where: { campoId: string } }) => this.turnos.get(where.campoId) ?? null,
    upsert: async ({ where, create, update }: { where: { campoId: string }; create: { datos: unknown; actualizadoPor: string | null }; update: { datos: unknown; actualizadoPor: string | null } }) => {
      const fila = this.turnos.has(where.campoId) ? update : create;
      const previa = this.turnos.get(where.campoId)?.actualizadoEn.getTime() ?? 0;
      this.turnos.set(where.campoId, { datos: fila.datos, actualizadoPor: fila.actualizadoPor, actualizadoEn: new Date(Math.max(Date.now(), previa + 1)) });
      return this.turnos.get(where.campoId)!;
    },
  };

  programaDiario = {
    findMany: async () => [
      { fecha: new Date("2026-12-02T00:00:00Z"), turnos: [{ horaInicio: "21:00", _count: { bloques: 3 } }, { horaInicio: "08:00", _count: { bloques: 2 } }] },
    ],
  };

  $transaction = async (arg: unknown) => {
    if (typeof arg === "function") return (arg as (tx: this) => Promise<unknown>)(this);
    return Promise.all(arg as Promise<unknown>[]);
  };

  $executeRaw = async () => 0;

  $queryRaw = async () => {
    throw new Error("sin base real en tests");
  };
}
