/**
 * Crea (o recupera) un administrador SIN clave conocida: queda con una clave aleatoria que nadie
 * ve y se emite un enlace de un solo uso (72 h) para que la persona elija la suya. El enlace se
 * escribe UNA vez en la consola de quien corre el seed / `crear-admin`.
 *
 * Reemplaza a la antigua clave inicial fija: en un servidor público, una clave conocida deja la
 * cuenta de administrador abierta hasta que su dueño entre por primera vez.
 */
import type { PrismaClient } from "@prisma/client";
import * as bcrypt from "bcrypt";
import { createHash, randomBytes } from "node:crypto";

const HORAS = 72;

export async function asegurarAdminConInvitacion(
  prisma: PrismaClient,
  email: string,
  nombre: string,
  opciones: { restablecer?: boolean } = {},
): Promise<string> {
  const claveDescartable = await bcrypt.hash(randomBytes(24).toString("base64url"), 12);
  const datos = {
    nombre,
    rol: "admin" as const,
    activo: true,
    passwordHash: claveDescartable,
    debeCambiarPassword: true,
    intentosFallidos: 0,
    bloqueadoHasta: null,
  };
  const usuario = await prisma.usuario.upsert({
    where: { email },
    create: { email, ...datos },
    // Un admin que ya existe conserva su clave, salvo que se pida restablecerla (recuperar el acceso).
    update: opciones.restablecer ? { ...datos, tokenVersion: { increment: 1 } } : { rol: "admin", activo: true },
  });

  const token = randomBytes(32).toString("base64url");
  await prisma.$transaction([
    prisma.tokenRecuperacion.updateMany({ where: { usuarioId: usuario.id, usadoEn: null }, data: { usadoEn: new Date() } }),
    prisma.tokenRecuperacion.create({
      data: {
        usuarioId: usuario.id,
        tokenHash: createHash("sha256").update(token).digest("hex"),
        expiraEn: new Date(Date.now() + HORAS * 3600_000),
      },
    }),
  ]);
  const base = (process.env.APP_URL ?? process.env.CORS_ORIGIN?.split(",")[0] ?? "http://localhost:5173").replace(/\/$/, "");
  return `${base}/?restablecer=${encodeURIComponent(token)}`;
}

export const HORAS_ENLACE_ADMIN = HORAS;
