/**
 * Crea el primer administrador (o recupera el acceso de uno existente). Los demás usuarios se
 * crean desde la pantalla "Usuarios" de la app.
 *
 *   npm run crear-admin -- --email hanssandovalb@gmail.com --nombre "Hans Sandoval"
 *
 * No hay clave inicial: el script imprime UN enlace de un solo uso (vale 72 h) con el que la
 * persona elige su contraseña. Si el correo ya existe lo deja como admin activo y le restablece
 * el acceso (sirve para recuperarlo si nadie más es admin).
 *
 * En Docker:  docker compose run --rm migrar npm run crear-admin -- --email ... --nombre "..."
 */
import { PrismaClient } from "@prisma/client";
import { HORAS_ENLACE_ADMIN, asegurarAdminConInvitacion } from "../prisma/invitacion-admin";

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
  const enlace = await asegurarAdminConInvitacion(prisma, email, nombre, { restablecer: true });
  await prisma.auditoria.create({ data: { accion: "admin_creado_por_script", detalle: { usuario: email } } });
  console.log(`\n✔  Admin ${email} listo.\n\n   Enlace para elegir su contraseña (un solo uso, vale ${HORAS_ENLACE_ADMIN} h):\n\n   ${enlace}\n`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
