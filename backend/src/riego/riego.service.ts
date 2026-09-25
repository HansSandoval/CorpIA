import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { FUENTE_DATOS, type FuenteDatos } from "../datos/fuente-datos";
import * as c from "../datos/calculos";
import { PlanStore } from "../planificacion/plan-store";
import { RiegoStore } from "./riego-store";
import { compararRiego, type ComparacionBase, type EntradaComparacion, type RegadoDia } from "./comparacion.logic";
import { indicadores, tendenciaSemanal, type InfoBloque } from "./cumplimiento.logic";
import { simularHoras } from "./simulador.logic";
import { SimuladorRiegoService } from "./simulador-riego.service";
import { diasSemana, hoyLocal, lunesDe, numeroSemanaIso, sumarDias, diasEntre } from "../lib/fecha";
import type {
  ComparacionRiego,
  FuenteRegistro,
  MesRegistro,
  RegistroDia,
  RegistroMes,
  RiegoLargoBloque,
  SemanaCumplimiento,
} from "../contracts";
import { MARGEN_CUMPLIMIENTO } from "../contracts";

/** Tope de un rango de fechas pedido de una vez (las series crecen día a día). */
export const MAX_DIAS_RANGO = 400;
/** La tendencia arma una sola comparación: 13 semanas ≈ el tope de 93 días. */
export const MAX_SEMANAS_TENDENCIA = 13;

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
    private readonly simulador: SimuladorRiegoService,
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
    const { base, info, simulado } = await this.comparacionBase(campoId, desdeIso, hastaIso);
    return { ...base, indicadores: indicadores(base, info), simulado };
  }

  /**
   * Cumplimiento semana a semana: las `semanas` que terminan en la semana de
   * `hastaLunes` (por defecto, la semana en curso). Una sola comparación para
   * todo el rango, recortada por semana.
   */
  async tendencia(campoId: string, semanas = 8, hastaLunes?: string): Promise<SemanaCumplimiento[]> {
    const n = Math.min(Math.max(Math.trunc(semanas) || 8, 1), MAX_SEMANAS_TENDENCIA);
    const ultimoLunes = lunesDe(hastaLunes ?? hoyLocal());
    const primerLunes = sumarDias(ultimoLunes, -7 * (n - 1));
    const { base } = await this.comparacionBase(campoId, primerLunes, sumarDias(ultimoLunes, 6));
    const lista = Array.from({ length: n }, (_, i) => {
      const lunes = sumarDias(primerLunes, 7 * i);
      return { lunes, domingo: sumarDias(lunes, 6), numero: numeroSemanaIso(lunes) };
    });
    return tendenciaSemanal(base, lista);
  }

  /** Datos de bloque que necesitan los indicadores (sector, mm/h, caudal). */
  async infoBloques(campoId: string): Promise<InfoBloque[]> {
    return (await this.fuente.bloques(campoId)).map((b) => ({
      codigo: b.codigo,
      sector: b.sector,
      ppSistemaMmh: b.ppSistemaMmh,
      caudalLs: b.caudalLs,
    }));
  }

  /** Comparación del rango con plan guardado + registro real (+ simulado donde corresponde). */
  async comparacionBase(
    campoId: string,
    desdeIso: string,
    hastaIso: string,
  ): Promise<{ base: ComparacionBase; info: InfoBloque[]; simulado: boolean }> {
    // Cruza bloques × días: sin tope, un rango de años sería una solicitud gigante.
    if (diasEntre(desdeIso, hastaIso) > 93) {
      throw new BadRequestException("La comparación admite hasta 3 meses por consulta.");
    }
    if (diasEntre(desdeIso, hastaIso) < 0) throw new BadRequestException("`desde` debe ser anterior a `hasta`.");
    const hoy = hoyLocal();
    const fechas = Array.from({ length: diasEntre(desdeIso, hastaIso) + 1 }, (_, i) => sumarDias(desdeIso, i));
    const lunesDelRango = [...new Set(fechas.map((f) => lunesDe(f)))];
    const [info, planes, registro, guardados, ventana] = await Promise.all([
      this.infoBloques(campoId),
      Promise.all(lunesDelRango.map((l) => this.store.leerPlan(campoId, l))),
      this.fuente.registroDiario(campoId, desdeIso, hastaIso),
      this.riegoStore.leer(campoId, desdeIso, hastaIso),
      this.simulador.ventana(campoId, hoy),
    ]);
    const bloques = info.map((b) => b.codigo);
    const idx = new Map(fechas.map((f, i) => [f, i]));

    // Planificado: junta todas las semanas (lunes) que toca el rango.
    const planificado: Record<string, (number | null)[]> = {};
    for (const b of bloques) planificado[b] = fechas.map(() => null);
    lunesDelRango.forEach((lunes, k) => {
      const plan = planes[k];
      if (!plan) return;
      diasSemana(lunes).forEach((fecha, i) => {
        const j = idx.get(fecha);
        if (j == null) return;
        for (const b of bloques) planificado[b][j] = plan.horas[b]?.[i] ?? null;
      });
    });

    // Regado: registro real + la fuente de cada fila (RiegoStore; cubre el modo archivo).
    const regado: Record<string, (RegadoDia | null)[]> = {};
    for (const b of bloques) regado[b] = fechas.map(() => null);
    for (const r of registro) {
      const j = idx.get(r.fecha);
      if (j == null || !(r.bloqueId in regado) || r.horasRiego <= 0) continue;
      regado[r.bloqueId][j] = { horas: r.horasRiego, fuente: "manual" as FuenteRegistro };
    }
    for (const g of guardados) {
      const j = idx.get(g.fecha);
      if (j == null || !(g.bloqueId in regado)) continue;
      regado[g.bloqueId][j] = { horas: g.horasRiego, fuente: g.fuente };
    }

    // Simulado: días sin NINGÚN registro real en el campo (día sin datos), dentro
    // de la ventana permitida, y solo donde había plan. Un día con datos reales,
    // aunque sean de pocos bloques, se respeta tal cual.
    let simulado = false;
    if (ventana) {
      const conDatos = new Set([...registro.map((r) => r.fecha), ...guardados.map((g) => g.fecha)]);
      for (const b of bloques) {
        fechas.forEach((fecha, j) => {
          const plan = planificado[b][j];
          if (!plan || plan <= 0 || conDatos.has(fecha) || fecha < ventana.desde || fecha > ventana.hasta) return;
          simulado = true;
          const horas = simularHoras(b, fecha, plan);
          regado[b][j] = horas > 0 ? { horas, fuente: "simulado" } : null;
        });
      }
    }

    const entrada: EntradaComparacion = { fechas, bloques, planificado, regado, margen: MARGEN_CUMPLIMIENTO, hoy };
    return { base: compararRiego(entrada), info, simulado };
  }
}
