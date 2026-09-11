/**
 * Deja Postgres listo en un solo paso, SIN destruir datos si ya existen:
 *   1. aplica las migraciones versionadas de `prisma/migrations/` (crea la
 *      base/tablas si no existen; si ya existen y están al día, no hace nada)
 *   2. siembra/reimporta los datos de referencia de La Redonda (seguro de
 *      re-correr — ver `prisma/seed.ts`)
 *
 * Uso:  npm run db:setup
 *
 * Lo único que tienes que poner tú es la contraseña de Postgres en backend/.env
 * (línea DATABASE_URL). Ver el README.
 *
 * Para tirar la base entera y empezar de cero (dev, nunca en producción):
 * npm run db:reset — es un comando aparte y explícito, no este.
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
  console.log("→ Aplicando migraciones a Postgres (crea lo que falte; no toca lo que ya está)…");
  run("npx prisma migrate deploy");
  console.log("\n→ Generando el cliente Prisma…");
  run("npx prisma generate");
  console.log("\n→ Sembrando/actualizando los datos de referencia de La Redonda…");
  run("npx prisma db seed");
  console.log(
    [
      "",
      "✔  Base lista. El backend usa Postgres para planificación y programación",
      "   diaria. El resto (campos/bloques/riego/clima/plantillas) todavía sale",
      "   del Excel hasta que se termine la migración a Prisma (Fase 2).",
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
      "   - la base ya tiene tablas de una `db push` anterior (sin historial de",
      "     migraciones) — corre una vez:",
      "       npx prisma migrate resolve --applied 20260911000000_init",
      "     y vuelve a intentar `npm run db:setup`.",
      "",
      "   Corrige lo que corresponda y vuelve a correr:  npm run db:setup",
      "",
    ].join("\n"),
  );
  process.exit(1);
}
