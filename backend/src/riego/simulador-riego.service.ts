import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { hoyLocal, sumarDias } from "../lib/fecha";

/** Hasta cuántos días hacia atrás se simula. */
const MAX_DIAS_SIMULADOS = 180;

/**
 * Decide DÓNDE se puede usar riego simulado (`simulador.logic.ts`):
 *   - solo si está habilitado: `RIEGO_SIMULADO=true`, o por defecto fuera de
 *     producción (`NODE_ENV !== "production"`); `RIEGO_SIMULADO=false` lo apaga;
 *   - nunca en un campo que ya tiene riego real del ICC — sea por un informe
 *     cargado o por la integración activa (ahí un día sin datos es un día sin
 *     datos, no se inventa);
 *   - solo en días ya cerrados (hasta ayer, máx. 180 días atrás). Dentro de
 *     esa ventana, `RiegoService` simula únicamente los días en que el campo
 *     no tiene NINGÚN registro real (día sin datos): jamás tapa ni reemplaza
 *     un dato real, ni inventa el futuro.
 */
/** Cuánto se recuerda la respuesta: cada comparación la pide, y cambia solo al cargar o deshacer un informe. */
const VIGENCIA_MS = 15_000;

@Injectable()
export class SimuladorRiegoService {
  private readonly recuerdo = new Map<string, { hasta: number; valor: boolean }>();

  constructor(private readonly prisma: PrismaService) {}

  /** Olvida lo recordado de un campo (se llama al cargar o deshacer un informe del ICC). */
  invalidar(campoId: string): void {
    for (const k of this.recuerdo.keys()) if (k.startsWith(`${campoId}|`)) this.recuerdo.delete(k);
  }

  habilitado(): boolean {
    const v = process.env.RIEGO_SIMULADO?.trim().toLowerCase();
    if (v === "true") return true;
    if (v === "false") return false;
    return process.env.NODE_ENV !== "production";
  }

  private async tieneIccActivo(campoId: string, hoy: string): Promise<boolean> {
    const clave = `${campoId}|${hoy}`;
    const recordado = this.recuerdo.get(clave);
    if (recordado && recordado.hasta > Date.now()) return recordado.valor;
    const valor = await this.consultarIccActivo(campoId, hoy);
    this.recuerdo.set(clave, { hasta: Date.now() + VIGENCIA_MS, valor });
    return valor;
  }

  private async consultarIccActivo(campoId: string, hoy: string): Promise<boolean> {
    try {
      const [integracion, registros] = await Promise.all([
        this.prisma.integracionCampo.count({
          where: { campo: { codigo: campoId }, proveedor: "icc_pro", activo: true },
        }),
        // Riego real nunca tiene fecha futura: lo que esté después de hoy son datos de prueba.
        this.prisma.registroRiego.findFirst({
          where: { bloque: { campo: { codigo: campoId } }, fuente: "icc_pro", fecha: { lte: new Date(`${hoy}T00:00:00Z`) } },
          select: { bloqueId: true },
        }),
      ]);
      return integracion > 0 || registros !== null;
    } catch {
      return false; // sin tabla/Postgres (tests, modo archivo): no hay integración
    }
  }

  /** Rango `[desde, hasta]` (ISO, inclusive) donde se puede simular, o null. */
  async ventana(campoId: string, hoy = hoyLocal()): Promise<{ desde: string; hasta: string } | null> {
    if (!this.habilitado() || (await this.tieneIccActivo(campoId, hoy))) return null;
    return { desde: sumarDias(hoy, -MAX_DIAS_SIMULADOS), hasta: sumarDias(hoy, -1) };
  }
}
