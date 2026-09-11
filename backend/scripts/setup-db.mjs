/**
 * Deja Postgres listo en un solo paso:
 *   1. aplica schema.prisma a la base (la crea si no existe)
 *   2. siembra los datos de La Redonda
 *
 * Uso:  npm run db:setup
 *
 * Lo único que tienes que poner tú es la contraseña de Postgres en backend/.env
 * (línea DATABASE_URL). Ver el README.
 */
import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

let url = "";
try {
  const env = readFileSync(join(root, ".env"), "utf-8");
  url = (env.match(/^\s*DATABASE_URL\s*=\s*"?([^"\r\n]+)"?/m) ?? [])[1] ?? "";
} catch {
  /* sin .env */
}

if (!url || url.includes("TU_PASSWORD") || url.includes("TU_CLAVE")) {
  console.error(
    [
      "",
      "✖  Falta tu contraseña de Postgres.",
      "",
      "   Abre  backend/.env  y en la línea DATABASE_URL reemplaza TU_PASSWORD",
      "   por la clave del usuario 'postgres' que pusiste al instalar Postgres:",
      "",
      '     DATABASE_URL="postgresql://postgres:MI_CLAVE@localhost:5432/riego"',
      "",
      "   Puerto: 5432 = PostgreSQL 17,  5433 = PostgreSQL 18.",
      "   La base 'riego' se crea sola. Después vuelve a correr:  npm run db:setup",
      "",
    ].join("\n"),
  );
  process.exit(1);
}

const run = (cmd) => execSync(cmd, { cwd: root, stdio: "inherit" });

try {
  console.log(
    "→ Aplicando el esquema a Postgres (recrea las tablas — Fase 1: todos los\n" +
      "  datos salen del seed o se regeneran desde la app)…",
  );
  run("npx prisma db push --force-reset --accept-data-loss --skip-generate");
  console.log("\n→ Generando el cliente Prisma…");
  run("npx prisma generate");
  console.log("\n→ Sembrando La Redonda…");
  run("npx prisma db seed");
  console.log(
    [
      "",
      "✔  Base lista. El backend ya usa Postgres para la planificación",
      "   (planes, ETo histórico y ayuda contextual). Lo demás sigue saliendo",
      "   del Excel hasta la Fase 2.",
      "",
      "   Arranca el backend con:  npm run start:dev",
      "",
    ].join("\n"),
  );
} catch {
  console.error(
    [
      "",
      "✖  No se pudo aplicar el esquema.",
      "",
      "   Lo más común:",
      "   - la contraseña de 'postgres' en backend/.env no es correcta",
      "   - el puerto no coincide (5432 = PostgreSQL 17, 5433 = PostgreSQL 18)",
      "",
      "   Corrige la línea DATABASE_URL en backend/.env y vuelve a correr:",
      "     npm run db:setup",
      "",
    ].join("\n"),
  );
  process.exit(1);
}
