import { Injectable, NotFoundException } from "@nestjs/common";
import { DatosService } from "../datos/datos.service";
import * as m from "../datos/mappers";
import type { RiegoLargoOverrideValor } from "../datos/mappers";
import { PlanStore } from "../planificacion/plan-store";
import { RiegoStore } from "./riego-store";
import { compararRiego, type EntradaComparacion, type RegadoDia } from "./comparacion.logic";
import { diasSemana, hoyLocal, lunesDe, sumarDias, diasEntre } from "../lib/fecha";
import type {
  ComparacionRiego,
  FuenteRegistro,
  RegistroDia,
  RegistroMes,
  RiegoLargoBloque,
} from "../contracts";
import { MARGEN_CUMPLIMIENTO } from "../contracts";

/**
 * Riego real (registro diario, agregados mensuales, riego largo).
 *
 * Fase 1: todo sale del Excel Registro Riegos.
 * Fase 2: se alimenta del informe `.xls` del ICC (subida de archivo, port de
 * `referencia/python/parser_eventos.py` + `pareador.py`) o de la API de ICC PRO
 * (`/api/accumulation/valves`). Ver ARQUITECTURA §5.
 */
@Injectable()
export class RiegoService {
  constructor(
    private readonly datos: DatosService,
    private readonly store: PlanStore,
    private readonly riegoStore: RiegoStore,
  ) {}

  registro(_campoId: string, desde?: string, hasta?: string): RegistroDia[] {
    return m.registroDiario(this.datos.excel, desde, hasta);
  }

  mensual(_campoId: string, anio?: number): RegistroMes[] {
    return m.registroMensual(this.datos.excel, anio);
  }

  async riegoLargo(campoId: string): Promise<RiegoLargoBloque[]> {
    const overrides = await this.store.leerRiegoLargo(campoId);
    return m.riegoLargo(this.datos.excel, overrides);
  }

  /**
   * Aplica un patch parcial al override manual de un bloque (`proximo` y/o
   * `frecuenciaDias` — la clave ausente no se toca, `null` explícito la
   * borra). Ver `PlanStore.guardarRiegoLargo`.
   */
  async guardarRiegoLargo(
    campoId: string,
    bloqueId: string,
    patch: RiegoLargoOverrideValor,
  ): Promise<RiegoLargoBloque[]> {
    // `PlanStore.guardarRiegoLargo` ignoraba en silencio un `bloqueId` que no
    // pertenece al campo (devolvía 200 sin cambiar nada). Se valida acá antes
    // de tocar el store, con 404 explícito.
    const existe = m.bloques(this.datos.excel, campoId).some((b) => b.codigo === bloqueId);
    if (!existe) throw new NotFoundException(`Bloque ${bloqueId} no existe en el campo ${campoId}`);
    await this.store.guardarRiegoLargo(campoId, bloqueId, patch);
    return this.riegoLargo(campoId);
  }

  /**
   * Compara lo planificado (`PlanStore`, semana a semana) con lo realmente
   * regado en `[desde, hasta]` — sin fechas, la semana en curso. Lo regado
   * combina el histórico del Excel (asumido `fuente: "manual"`, es lo que
   * hoy se carga a mano) con el overlay de `RiegoStore` (`registro_riego` en
   * Postgres o `.data/`), que gana si hay dato en ambos para el mismo día.
   * Ver `comparacion.logic.ts` — motor puro, duplicado en el frontend.
   */
  async compararConPlan(campoId: string, desde?: string, hasta?: string): Promise<ComparacionRiego> {
    const desdeIso = desde ?? lunesDe(hoyLocal());
    const hastaIso = hasta ?? sumarDias(lunesDe(hoyLocal()), 6);
    const fechas = Array.from({ length: diasEntre(desdeIso, hastaIso) + 1 }, (_, i) => sumarDias(desdeIso, i));
    const bloques = m.bloques(this.datos.excel, campoId).map((b) => b.codigo);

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

    // Regado: histórico Excel (base) + overlay de RiegoStore (gana).
    const regado: Record<string, (RegadoDia | null)[]> = {};
    for (const b of bloques) regado[b] = fechas.map(() => null);
    for (const r of m.registroDiario(this.datos.excel, desdeIso, hastaIso)) {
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
