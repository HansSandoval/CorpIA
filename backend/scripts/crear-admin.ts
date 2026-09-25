/**
 * Crea el primer administrador (o restablece uno existente a la clave
 * inicial). Los demás usuarios se crean desde la pantalla "Usuarios" de la app.
 *
 *   npm run crear-admin -- --email hanssandovalb@gmail.com --nombre "Hans Sandoval"
 *
 * Entra con la clave inicial `Corpia123` y la app le obliga a cambiarla.
 * Seguro de re-correr: si el correo ya existe lo deja como admin activo, con
 * clave inicial y cambio obligatorio (sirve para recuperar el acceso si nadie
 * más es admin).
 */
import { PrismaClient } from "@prisma/client";
import * as bcrypt from "bcrypt";

const PASSWORD_INICIAL = "Corpia123";
const prisma = new PrismaClient();

function arg(nombre: string): string | undefined {
  const i = process.argv.indexOf(`--${nombre}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const email = arg("email")?.trim().toLowerCase();
  const nombre = arg("nombre")?.trim();
  if (!email || !nombre || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    console.error('\nUso: npm run crear-admin -- --email correo@dominio.cl --nombre "Nombre Apellido"\n');
    process.exit(1);
  }
  const passwordHash = await bcrypt.hash(PASSWORD_INICIAL, 12);
  const datos = {
    nombre,
    rol: "admin" as const,
    activo: true,
    passwordHash,
    debeCambiarPassword: true,
    intentosFallidos: 0,
    bloqueadoHasta: null,
  };
  await prisma.usuario.upsert({
    where: { email },
    create: { email, ...datos },
    update: { ...datos, tokenVersion: { increment: 1 } },
  });
  await prisma.auditoria.create({ data: { accion: "admin_creado_por_script", detalle: { usuario: email } } });
  console.log(`\n✔  Admin ${email} listo. Clave inicial: ${PASSWORD_INICIAL} (se pide cambiarla al entrar).\n`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
