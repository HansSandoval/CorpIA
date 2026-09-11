/**
 * Crea (o actualiza) un usuario y le da acceso a un campo — necesario antes
 * de poder usar `/auth/login`, porque no hay pantalla de registro.
 *
 * Uso:
 *   npx ts-node scripts/crear-usuario.ts \
 *     --email hanss@ejemplo.com --password "una-clave-larga" \
 *     --nombre "Hans Sandoval" --campo la-redonda --rol admin
 *
 * --rol: admin | jefe | operador (default: admin)
 * Si el email ya existe, actualiza el nombre/clave y el rol en ese campo
 * (no lo duplica) — seguro de re-correr.
 */
import { PrismaClient } from "@prisma/client";
import * as bcrypt from "bcrypt";

const prisma = new PrismaClient();

function arg(nombre: string): string | undefined {
  const i = process.argv.indexOf(`--${nombre}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main() {
  const email = arg("email")?.toLowerCase();
  const password = arg("password");
  const nombre = arg("nombre");
  const campoCodigo = arg("campo");
  const rol = arg("rol") ?? "admin";

  if (!email || !password || !nombre || !campoCodigo) {
    console.error(
      [
        "",
        "Uso:",
        "  npx ts-node scripts/crear-usuario.ts --email X --password Y --nombre Z --campo la-redonda [--rol admin|jefe|operador]",
        "",
      ].join("\n"),
    );
    process.exit(1);
  }
  if (password.length < 8) {
    console.error("La contraseña debe tener al menos 8 caracteres.");
    process.exit(1);
  }
  if (!["admin", "jefe", "operador"].includes(rol)) {
    console.error('--rol debe ser "admin", "jefe" u "operador".');
    process.exit(1);
  }

  const campo = await prisma.campo.findUnique({ where: { codigo: campoCodigo } });
  if (!campo) {
    console.error(`No existe un campo con código "${campoCodigo}" en Postgres. Corre antes: npm run db:setup`);
    process.exit(1);
  }

  const passwordHash = await bcrypt.hash(password, 12);
  const usuario = await prisma.usuario.upsert({
    where: { email },
    create: { email, nombre, passwordHash, activo: true },
    update: { nombre, passwordHash, activo: true },
  });

  await prisma.usuarioCampo.upsert({
    where: { usuarioId_campoId: { usuarioId: usuario.id, campoId: campo.id } },
    create: { usuarioId: usuario.id, campoId: campo.id, rol: rol as "admin" | "jefe" | "operador" },
    update: { rol: rol as "admin" | "jefe" | "operador" },
  });

  console.log(`\n✔  ${email} — rol "${rol}" en "${campoCodigo}". Ya puede hacer login en POST /auth/login.\n`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
