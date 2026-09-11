/**
 * DESTRUCTIVO — tira TODAS las tablas y las vuelve a crear desde cero, y
 * reaplica el seed. Solo para desarrollo; nunca contra una base con datos
 * reales que te importe conservar (planes, cuentas de usuario, etc.).
 *
 * `npm run db:setup` (el flujo normal) NUNCA hace esto — aplica migraciones
 * sin tocar lo que ya existe. Este comando es aparte, explícito, y solo se
 * corre cuando de verdad quieres empezar de cero.
 *
 * Uso:  npm run db:reset
 */
import { execSync } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const run = (cmd) => execSync(cmd, { cwd: root, stdio: "inherit" });

console.log(
  [
    "",
    "⚠  Esto va a BORRAR todas las tablas de la base 'riego' y recrearlas",
    "   desde cero (migraciones + seed). Cualquier plan, programa diario o",
    "   cuenta de usuario que hubiera se pierde.",
    "",
  ].join("\n"),
);

try {
  // `migrate reset` ya pide confirmación interactiva salvo --force; se deja
  // explícito acá (no en el flujo normal) para que sea imposible gatillarlo
  // sin querer desde otro script.
  run("npx prisma migrate reset --force --skip-generate");
  console.log("\n✔  Base reseteada y sembrada desde cero.\n");
} catch {
  console.error("\n✖  No se pudo resetear la base — revisa DATABASE_URL en backend/.env.\n");
  process.exit(1);
}
