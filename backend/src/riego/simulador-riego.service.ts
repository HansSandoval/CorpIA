import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { hoyLocal, sumarDias } from "../lib/fecha";

/** Hasta cuántos días hacia atrás se simula. */
const MAX_DIAS_SIMULADOS = 180;

/**
 * Decide DÓNDE se puede usar riego simulado (`simulador.logic.ts`):
 *   - solo si está habilitado: `RIEGO_SIMULADO=true`, o por defecto fuera de
 *     producción (`NODE_ENV !== "production"`); `RIEGO_SIMULADO=false` lo apaga;
 *   - nunca en un campo con la integración ICC PRO activa (ahí un día sin
 *     datos es un día sin datos, no se inventa);
 *   - solo en días ya cerrados (hasta ayer, máx. 180 días atrás). Dentro de
 *     esa ventana, `RiegoService` simula únicamente los días en que el campo
 *     no tiene NINGÚN registro real (día sin datos): jamás tapa ni reemplaza
 *     un dato real, ni inventa el futuro.
 */
@Injectable()
export class SimuladorRiegoService {
  constructor(private readonly prisma: PrismaService) {}

  habilitado(): boolean {
    const v = process.env.RIEGO_SIMULADO?.trim().toLowerCase();
    if (v === "true") return true;
    if (v === "false") return false;
    return process.env.NODE_ENV !== "production";
  }

  private async tieneIccActivo(campoId: string): Promise<boolean> {
    try {
      const n = await this.prisma.integracionCampo.count({
        where: { campo: { codigo: campoId }, proveedor: "icc_pro", activo: true },
      });
      return n > 0;
    } catch {
      return false; // sin tabla/Postgres (tests, modo archivo): no hay integración
    }
  }

  /** Rango `[desde, hasta]` (ISO, inclusive) donde se puede simular, o null. */
  async ventana(campoId: string, hoy = hoyLocal()): Promise<{ desde: string; hasta: string } | null> {
    if (!this.habilitado() || (await this.tieneIccActivo(campoId))) return null;
    return { desde: sumarDias(hoy, -MAX_DIAS_SIMULADOS), hasta: sumarDias(hoy, -1) };
  }
}
