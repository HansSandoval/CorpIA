import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { FUENTE_DATOS, type FuenteDatos } from "../datos/fuente-datos";
import * as c from "../datos/calculos";
import { PlanStore } from "../planificacion/plan-store";
import { RiegoStore } from "./riego-store";
import { compararRiego, type EntradaComparacion, type RegadoDia } from "./comparacion.logic";
import { diasSemana, hoyLocal, lunesDe, sumarDias, diasEntre } from "../lib/fecha";
import type {
  ComparacionRiego,
  FuenteRegistro,
  MesRegistro,
  RegistroDia,
  RegistroMes,
  RiegoLargoBloque,
} from "../contracts";
import { MARGEN_CUMPLIMIENTO } from "../contracts";

/** Tope de un rango de fechas pedido de una vez (las series crecen día a día). */
export const MAX_DIAS_RANGO = 400;

/** Sin fechas = temporada actual (mayo→abril); nunca todo el historial. Rango > MAX_DIAS_RANGO -> 400. */
export function rangoAcotado(desde?: string, hasta?: string): { desde: string; hasta: string } {
  const temporada = c.temporadaDe(hoyLocal());
  const d = desde ?? (hasta ? sumarDias(hasta, -365) : temporada.desde);
  const h = hasta ?? (desde ? sumarDias(desde, 365) : temporada.hasta);
  if (diasEntre(d, h) > MAX_DIAS_RANGO) {
    throw new BadRequestException(`El rango no puede superar ${MAX_DIAS_RANGO} días; pídelo por partes.`);
  }
  return { desde: d, hasta: h };
}

/**
 * Riego real (registro diario, agregados mensuales, riego largo) desde
 * `registro_riego`. Lo alimenta la carga manual y, en Fase 2, el informe `.xls`
 * del ICC o su API (`/api/accumulation/valves`). Ver ARQUITECTURA §5.
 */
@Injectable()
export class RiegoService {
  constructor(
    @Inject(FUENTE_DATOS) private readonly fuente: FuenteDatos,
    private readonly store: PlanStore,
    private readonly riegoStore: RiegoStore,
  ) {}

  registro(campoId: string, desde?: string, hasta?: string): Promise<RegistroDia[]> {
    const r = rangoAcotado(desde, hasta);
    return this.fuente.registroDiario(campoId, r.desde, r.hasta);
  }

  /** Por año calendario si viene `anio`; si no, la temporada actual. */
  mensual(campoId: string, anio?: number): Promise<RegistroMes[]> {
    const r = anio ? { desde: `${anio}-01-01`, hasta: `${anio}-12-31` } : c.temporadaDe(hoyLocal());
    return this.fuente.registroMensual(campoId, r.desde, r.hasta);
  }

  /** Índice liviano de meses con riego, para navegar sin traer el historial. */
  meses(campoId: string): Promise<MesRegistro[]> {
    return this.fuente.mesesConRegistro(campoId);
  }

  async riegoLargo(campoId: string): Promise<RiegoLargoBloque[]> {
    const [bloques, ultimos, overrides] = await Promise.all([
      this.fuente.bloques(campoId),
      this.fuente.ultimosRiegosLargos(campoId),
      this.store.leerRiegoLargo(campoId),
    ]);
    return c.riegoLargo(bloques.map((b) => b.codigo), ultimos, overrides);
  }

  /**
   * Aplica un patch parcial al override manual de un bloque (`proximo` y/o
   * `frecuenciaDias` — la clave ausente no se toca, `null` explícito la
   * borra). Ver `PlanStore.guardarRiegoLargo`.
   */
  async guardarRiegoLargo(
    campoId: string,
    bloqueId: string,
    patch: c.RiegoLargoOverrideValor,
  ): Promise<RiegoLargoBloque[]> {
    const existe = (await this.fuente.bloques(campoId)).some((b) => b.codigo === bloqueId);
    if (!existe) throw new NotFoundException(`Bloque ${bloqueId} no existe en el campo ${campoId}`);
    await this.store.guardarRiegoLargo(campoId, bloqueId, patch);
    return this.riegoLargo(campoId);
  }

  /**
   * Compara lo planificado (`PlanStore`, semana a semana) con lo realmente
   * regado en `[desde, hasta]` — sin fechas, la semana en curso. Lo regado sale
   * de `registro_riego`; `RiegoStore` aporta la fuente de cada fila (manual,
   * icc_pro…) y cubre el modo archivo.
   * Ver `comparacion.logic.ts` — motor puro, duplicado en el frontend.
   */
  async compararConPlan(campoId: string, desde?: string, hasta?: string): Promise<ComparacionRiego> {
    const desdeIso = desde ?? (hasta ? sumarDias(hasta, -6) : lunesDe(hoyLocal()));
    const hastaIso = hasta ?? sumarDias(desdeIso, 6);
    // Cruza bloques × días: sin tope, un rango de años sería una solicitud gigante.
    if (diasEntre(desdeIso, hastaIso) > 93) {
      throw new BadRequestException("La comparación admite hasta 3 meses por consulta.");
    }
    const fechas = Array.from({ length: diasEntre(desdeIso, hastaIso) + 1 }, (_, i) => sumarDias(desdeIso, i));
    const bloques = (await this.fuente.bloques(campoId)).map((b) => b.codigo);

    // Planificado: junta todas las semanas (lunes) que toca el rango.
    const planificado: Record<string, (number | null)[]> = {};
    for (const b of bloques) planificado[b] = fechas.map(() => null);
    const lunesDelRango = new Set(fechas.map((f) => lunesDe(f)));
    for (const lunes of lunesDelRango) {
      const plan = await this.store.leerPlan(campoId, lunes);
      if (!plan) continue;
      diasSemana(lunes).forEach((fecha, i) => {
        const idx = fechas.indexOf(fecha);
        if (idx < 0) return;
        for (const b of bloques) planificado[b][idx] = plan.horas[b]?.[i] ?? null;
      });
    }

    // Regado: registro real + la fuente de cada fila (RiegoStore; cubre el modo archivo).
    const regado: Record<string, (RegadoDia | null)[]> = {};
    for (const b of bloques) regado[b] = fechas.map(() => null);
    for (const r of await this.fuente.registroDiario(campoId, desdeIso, hastaIso)) {
      const idx = fechas.indexOf(r.fecha);
      if (idx < 0 || !(r.bloqueId in regado) || r.horasRiego <= 0) continue;
      regado[r.bloqueId][idx] = { horas: r.horasRiego, fuente: "manual" as FuenteRegistro };
    }
    for (const g of await this.riegoStore.leer(campoId, desdeIso, hastaIso)) {
      const idx = fechas.indexOf(g.fecha);
      if (idx < 0 || !(g.bloqueId in regado)) continue;
      regado[g.bloqueId][idx] = { horas: g.horasRiego, fuente: g.fuente };
    }

    const entrada: EntradaComparacion = { fechas, bloques, planificado, regado, margen: MARGEN_CUMPLIMIENTO };
    return compararRiego(entrada);
  }
}
