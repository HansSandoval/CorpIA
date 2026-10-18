import { BadRequestException, Injectable, type PipeTransform } from "@nestjs/common";

/** Profundidad máxima de un cuerpo legítimo (el plan semanal llega a ~4 niveles). */
export const PROFUNDIDAD_MAXIMA = 16;

// NUL: Postgres no puede guardarlo en texto (daba 500). Sustituto suelto: no es UTF-8 válido y también rompe el guardado.
const NUL = /\u0000/;
const SUSTITUTO_SUELTO = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;

/** Devuelve el motivo por el que la entrada no es segura, o null. Recorrido iterativo: no se desborda con anidamientos enormes. */
export function motivoEntradaInsegura(valor: unknown): string | null {
  const pila: { v: unknown; nivel: number }[] = [{ v: valor, nivel: 0 }];
  let visitados = 0;
  while (pila.length) {
    const { v, nivel } = pila.pop()!;
    if (typeof v === "string") {
      if (NUL.test(v) || SUSTITUTO_SUELTO.test(v)) return "contiene caracteres no válidos";
    } else if (v !== null && typeof v === "object") {
      if (nivel >= PROFUNDIDAD_MAXIMA) return "está demasiado anidado";
      if (++visitados > 200_000) return "es demasiado grande";
      if (Array.isArray(v)) for (const x of v) pila.push({ v: x, nivel: nivel + 1 });
      else
        for (const k of Object.keys(v)) {
          if (NUL.test(k) || SUSTITUTO_SUELTO.test(k)) return "contiene caracteres no válidos";
          pila.push({ v: (v as Record<string, unknown>)[k], nivel: nivel + 1 });
        }
    }
  }
  return null;
}

/**
 * Primer pipe global (antes de la validación): rechaza con 400 cuerpos, consultas y parámetros con texto que la base de
 * datos no puede guardar (NUL, sustitutos Unicode sueltos) o anidados sin límite (desbordaban la pila del validador → 500).
 */
@Injectable()
export class EntradaSeguraPipe implements PipeTransform {
  transform(valor: unknown) {
    const motivo = motivoEntradaInsegura(valor);
    if (motivo) throw new BadRequestException(`La solicitud ${motivo}.`);
    return valor;
  }
}
