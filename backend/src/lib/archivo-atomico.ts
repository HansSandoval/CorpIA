/**
 * Escritura atómica de JSON a disco — para el fallback de archivo
 * (`PlanStore`, `ProgramaDiarioStore`) cuando no hay Postgres. Escribe a un
 * temporal en el MISMO directorio y hace `rename` — en NTFS/ext4/APFS el
 * rename es atómico, así que un proceso muerto a mitad de la escritura deja
 * el archivo viejo intacto (o el nuevo completo), nunca uno truncado o a
 * medio escribir. `writeFileSync` directo sobre el destino no da esa
 * garantía.
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { randomUUID } from "node:crypto";
import { Logger } from "@nestjs/common";

const log = new Logger("ArchivoAtomico");

export function escribirJsonAtomico(ruta: string, data: unknown): void {
  mkdirSync(dirname(ruta), { recursive: true });
  const tmp = `${ruta}.tmp-${randomUUID()}`;
  try {
    writeFileSync(tmp, JSON.stringify(data, null, 2), "utf-8");
    renameSync(tmp, ruta);
  } catch (err) {
    log.error(`No se pudo escribir ${ruta}: ${(err as Error).message}`);
    throw err;
  }
}

/** Lee y parsea JSON; si no existe o está corrupto, devuelve `fallback` (y loguea si está corrupto). */
export function leerJson<T>(ruta: string, fallback: T): T {
  try {
    if (!existsSync(ruta)) return fallback;
    return JSON.parse(readFileSync(ruta, "utf-8")) as T;
  } catch (err) {
    log.warn(`No se pudo leer ${ruta} (¿archivo corrupto?): ${(err as Error).message}`);
    return fallback;
  }
}
