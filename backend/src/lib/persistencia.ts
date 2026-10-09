/**
 * Elige dónde se guarda lo que escribe el usuario (planes, programa diario,
 * riego real). Postgres es la única fuente de verdad en producción.
 *
 * En desarrollo, si no hay base, las tiendas caen a archivos JSON en `.data/`
 * para poder trabajar sin Postgres. En producción NO hay respaldo en archivo:
 * dentro de un contenedor esos archivos se pierden al redesplegar, así que una
 * caída de la base responde 503 y el usuario reintenta, en vez de guardar en
 * un lugar que después no existe.
 */
import { Logger, ServiceUnavailableException } from "@nestjs/common";
import type { PrismaService } from "../prisma/prisma.service";

export const ARCHIVO_PERMITIDO = process.env.NODE_ENV !== "production";

/** Un chequeo exitoso vale por este tiempo; un fallo no se recuerda (se reintenta en la próxima llamada). */
const VIGENCIA_OK_MS = 5_000;

export interface EstadoPostgres {
  okHasta: number;
  avisado: boolean;
}

export const nuevoEstadoPostgres = (): EstadoPostgres => ({ okHasta: 0, avisado: false });

export async function postgresDisponible(
  prisma: PrismaService,
  estado: EstadoPostgres,
  log: Logger,
  quien: string,
): Promise<boolean> {
  if (Date.now() < estado.okHasta) return true;
  try {
    await prisma.$queryRaw`SELECT 1`;
    estado.okHasta = Date.now() + VIGENCIA_OK_MS;
    estado.avisado = false;
    return true;
  } catch (err) {
    if (!ARCHIVO_PERMITIDO) {
      log.error(`${quien}: sin conexión a Postgres (${(err as Error).message})`);
      throw new ServiceUnavailableException("No hay conexión con la base de datos. Intenta de nuevo en un momento.");
    }
    if (!estado.avisado) {
      log.warn(`${quien}: sin Postgres, se guarda en archivo (.data/). Solo para desarrollo.`);
      estado.avisado = true;
    }
    return false;
  }
}
