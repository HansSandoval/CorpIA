import { ConflictException } from "@nestjs/common";

/**
 * Control de versión al guardar (bloqueo optimista). El cliente manda en `siVersion` el
 * `actualizadoEn` que vio al leer, o `SIN_GUARDAR` si en ese momento no había nada guardado.
 * Si lo que hay en la base ya es otra cosa, alguien guardó en el medio: 409, no se pisa.
 * Hay que llamarlo dentro de la transacción y con el candado ya tomado.
 */
export const SIN_GUARDAR = "sin-guardar";

export function exigirVersion(actual: Date | null | undefined, siVersion: string | undefined, que: string): void {
  if (!siVersion || !actual) return;
  if (actual.toISOString() !== siVersion) {
    throw new ConflictException(`${que} cambió desde que se cargó: otra persona o pestaña guardó antes. Vuelve a cargar.`);
  }
}
