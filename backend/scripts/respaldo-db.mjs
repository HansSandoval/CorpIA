// Respaldo de la base de CorpIA: `pg_dump` en formato comprimido, verificado
// con `pg_restore --list`, con retención por días. Lee DATABASE_URL de
// backend/.env (no imprime la clave).
//
// Uso:
//   node scripts/respaldo-db.mjs                    -> backups/diarios/
//   node scripts/respaldo-db.mjs --dir D:\respaldos  -> otra carpeta
//   RETENCION_DIAS=60 node scripts/respaldo-db.mjs   -> conserva 60 días
//
// Restaurar (en una base vacía, nunca sobre la que está en uso):
//   pg_restore --clean --if-exists --no-owner -d "postgresql://..." archivo.dump
//
// Para programarlo (Windows): Programador de tareas, diario, ejecutar
// `node scripts/respaldo-db.mjs` con "Iniciar en" = carpeta backend.

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const aqui = dirname(fileURLToPath(import.meta.url));
const backend = resolve(aqui, "..");
const args = process.argv.slice(2);
const dirArg = args.indexOf("--dir") >= 0 ? args[args.indexOf("--dir") + 1] : null;
const destino = resolve(dirArg ?? join(backend, "..", "backups", "diarios"));
const retencionDias = Number(process.env.RETENCION_DIAS ?? 30);

function leerDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const env = join(backend, ".env");
  if (!existsSync(env)) throw new Error("No encuentro backend/.env ni DATABASE_URL");
  const m = readFileSync(env, "utf8").match(/^\s*DATABASE_URL\s*=\s*"?([^"\r\n]+)/m);
  if (!m) throw new Error("backend/.env no tiene DATABASE_URL");
  return m[1];
}

function bin(nombre) {
  const candidatos = [
    process.env.PG_BIN ? join(process.env.PG_BIN, `${nombre}.exe`) : null,
    `C:/Program Files/PostgreSQL/17/bin/${nombre}.exe`,
    nombre,
  ].filter(Boolean);
  return candidatos.find((c) => c === nombre || existsSync(c)) ?? nombre;
}

function correr(ejecutable, argumentos, entorno) {
  const r = spawnSync(ejecutable, argumentos, { env: { ...process.env, ...entorno }, encoding: "utf8", maxBuffer: 1e8 });
  if (r.error) throw r.error;
  return { code: r.status, out: (r.stdout ?? "") + (r.stderr ?? "") };
}

function sello() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

const url = new URL(leerDatabaseUrl());
const entorno = {
  PGHOST: url.hostname,
  PGPORT: url.port || "5432",
  PGUSER: decodeURIComponent(url.username),
  PGPASSWORD: decodeURIComponent(url.password),
  PGDATABASE: decodeURIComponent(url.pathname.slice(1)),
};
const etiqueta = `${entorno.PGHOST}:${entorno.PGPORT}/${entorno.PGDATABASE}`;

mkdirSync(destino, { recursive: true });
const archivo = join(destino, `riego-${sello()}.dump`);
const tmp = `${archivo}.parcial`;

const dump = correr(bin("pg_dump"), ["--format=custom", "--compress=6", "--no-owner", "--file", tmp, entorno.PGDATABASE], entorno);
if (dump.code !== 0) {
  if (existsSync(tmp)) unlinkSync(tmp);
  console.error(`ERROR pg_dump (${etiqueta}):\n${dump.out.trim()}`);
  process.exit(1);
}

// Verificación: el archivo debe poder leerse como respaldo completo.
const lista = correr(bin("pg_restore"), ["--list", tmp], {});
if (lista.code !== 0 || !/TABLE DATA/.test(lista.out)) {
  unlinkSync(tmp);
  console.error(`ERROR: el respaldo no se pudo verificar (${etiqueta}):\n${lista.out.trim()}`);
  process.exit(1);
}
const tablas = (lista.out.match(/TABLE DATA/g) ?? []).length;
const { renameSync } = await import("node:fs");
renameSync(tmp, archivo);
const kb = Math.round(statSync(archivo).size / 1024);
console.log(`OK respaldo ${archivo} (${kb} KB, ${tablas} tablas verificadas)`);

// Retención: borra solo respaldos de este script de más de N días.
const limite = Date.now() - retencionDias * 24 * 3600 * 1000;
let borrados = 0;
for (const f of readdirSync(destino)) {
  if (!/^riego-\d{8}-\d{6}\.dump$/.test(f)) continue;
  const ruta = join(destino, f);
  if (statSync(ruta).mtimeMs < limite) {
    unlinkSync(ruta);
    borrados++;
  }
}
const quedan = readdirSync(destino).filter((f) => /^riego-\d{8}-\d{6}\.dump$/.test(f)).length;
console.log(`retención ${retencionDias} días: ${borrados} borrados, ${quedan} conservados en ${destino}`);
