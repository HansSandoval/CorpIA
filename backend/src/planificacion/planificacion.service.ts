import { BadRequestException, Injectable } from "@nestjs/common";
import { DatosService } from "../datos/datos.service";
import * as m from "../datos/mappers";
import { generarPlanAuto, type BloqueAuto } from "./plan-auto.logic";
import { PlanStore, type PlanGuardado } from "./plan-store";
import { SECTORES } from "../contracts";
import { diasEntre, sumarDias } from "../lib/fecha";
import type {
  AutoPlanRequest,
  AutoPlanResultado,
  AyudaContextual,
  CaudalimetroMes,
  EtoHistorico,
  EtoHistoricoInput,
  PlanSemana,
  PlanSemanaInput,
  ResumenCampo,
  SemanaDatos,
} from "../contracts";

const nulos = <T>(): T[] => new Array(7).fill(null) as T[];

const CONFIG_DEFECTO = { modo: "historico" as const, frecuenciaDias: 2 };

/**
 * Planificación. El cálculo de reposición semanal vive en `reposicion.logic.ts`
 * y lo ejecuta el frontend. El motor del plan automático es
 * `plan-auto.logic.ts`. Lo que el usuario edita se persiste vía `PlanStore`
 * (Postgres si hay, si no JSON). Ver PLANIFICACION_DISEÑO.md.
 */
@Injectable()
export class PlanificacionService {
  constructor(
    private readonly datos: DatosService,
    private readonly store: PlanStore,
  ) {}

  /** Punto de partida crudo de la semana (compat: lo usaba el frontend viejo). */
  semana(_campoId: string, lunes: string): SemanaDatos {
    return m.semanaDatos(this.datos.excel, lunes);
  }

  resumen(campoId: string, anioMes?: string): ResumenCampo {
    return { ...m.resumen(this.datos.excel, anioMes), campoId };
  }

  // ------------------------------------------------------------- plan semana

  async planSemana(campoId: string, lunesRaw: string): Promise<PlanSemana> {
    const x = this.datos.excel;
    const prefill = m.semanaDatos(x, lunesRaw);
    const { lunes, dias } = prefill;
    const ids = m.bloques(x, campoId).map((b) => b.id);
    const guardado = await this.store.leerPlan(campoId, lunes);

    const largoResuelto = await this.riegoLargoResuelto(campoId);
    const marcaLargo = this.riegoLargoDiaSemana(largoResuelto, dias);

    if (guardado) {
      return {
        lunes,
        dias,
        et0: fijar7(guardado.et0, prefill.et0),
        et0Real: fijar7(guardado.et0Real, prefill.et0Real),
        lluvia: fijar7(guardado.lluvia, prefill.lluvia),
        horas: completar(ids, guardado.horas, prefill.horas),
        origen: completar(ids, guardado.origen, {}),
        riegoLargoDia: { ...marcaLargo, ...(guardado.riegoLargoDia ?? {}) },
        config: guardado.config ?? CONFIG_DEFECTO,
        anotaciones: guardado.anotaciones ?? {},
        horasDisponiblesPorSector: completar(SECTORES, guardado.horasDisponiblesPorSector, {}),
        guardado: true,
        actualizadoEn: guardado.actualizadoEn,
      };
    }

    return {
      lunes,
      dias,
      et0: prefill.et0,
      et0Real: prefill.et0Real,
      lluvia: prefill.lluvia,
      horas: prefill.horas,
      origen: Object.fromEntries(ids.map((id) => [id, nulos()])),
      riegoLargoDia: marcaLargo,
      config: CONFIG_DEFECTO,
      anotaciones: {},
      horasDisponiblesPorSector: Object.fromEntries(SECTORES.map((s) => [s, nulos()])),
      guardado: false,
    };
  }

  async guardarPlan(campoId: string, input: PlanSemanaInput): Promise<PlanSemana> {
    this.validarBloquesDelCampo(campoId, [
      ...Object.keys(input.horas),
      ...Object.keys(input.origen),
      ...Object.keys(input.riegoLargoDia),
    ]);
    this.validarSectores(Object.keys(input.horasDisponiblesPorSector ?? {}));
    const lunes = m.semanaDatos(this.datos.excel, input.lunes).lunes;
    const plan: PlanGuardado = {
      et0: input.et0,
      et0Real: input.et0Real,
      lluvia: input.lluvia,
      horas: input.horas,
      origen: input.origen,
      riegoLargoDia: input.riegoLargoDia,
      config: input.config ?? CONFIG_DEFECTO,
      anotaciones: input.anotaciones ?? {},
      horasDisponiblesPorSector: input.horasDisponiblesPorSector ?? {},
    };
    await this.store.guardarPlan(campoId, lunes, plan, input.siVersion);
    return this.planSemana(campoId, lunes);
  }

  // --------------------------------------------------------------- automático

  async auto(campoId: string, req: AutoPlanRequest): Promise<AutoPlanResultado> {
    const x = this.datos.excel;
    const { lunes, dias } = m.semanaDatos(x, req.lunes);
    const bloques = m.bloques(x, campoId);

    // Estado actual: lo que manda el frontend; si no, lo guardado; si no, el
    // punto de partida (registro real de la semana).
    let horasActuales = req.horasActuales;
    let origenActual = req.origenActual ?? {};
    if (!horasActuales) {
      const guardado = await this.store.leerPlan(campoId, lunes);
      if (guardado) {
        horasActuales = guardado.horas;
        origenActual = guardado.origen;
      } else {
        horasActuales = m.semanaDatos(x, lunes).horas;
      }
    }

    const eto = await this.etoHistorico(campoId);

    // Ancla: último riego real + último riego planificado la semana anterior
    // (así planificar semana tras semana encadena la frecuencia).
    const ultimoRiego = m.ultimoRiegoPrevio(x, lunes);
    const prev = await this.store.leerPlan(campoId, sumarDias(lunes, -7));
    if (prev) {
      const prevDias = Array.from({ length: 7 }, (_, i) => sumarDias(lunes, -7 + i));
      for (const b of bloques) {
        const h = prev.horas[b.id];
        if (!h) continue;
        for (let d = 6; d >= 0; d--) {
          if (h[d] != null) {
            const f = prevDias[d];
            if (!ultimoRiego[b.id] || f > ultimoRiego[b.id]!) ultimoRiego[b.id] = f;
            break;
          }
        }
      }
    }

    const bloquesAuto: BloqueAuto[] = bloques.map((b) => ({
      id: b.id,
      zona: b.orientacion === "O" ? "ORIENTE" : "PONIENTE",
      mmPorRiego: b.mmPorRiego,
      horasNormales: b.horasNormales ?? 2,
    }));

    const largoResuelto = await this.riegoLargoResuelto(campoId);

    return generarPlanAuto({
      dias,
      modo: req.modo,
      frecuenciaDias: req.frecuenciaDias ?? 2,
      bloques: bloquesAuto,
      pctReposicion: m.pctReposicionPorZona(x),
      etoDia: (iso) => m.etoDiaRef(eto, iso),
      ultimoRiego,
      riegoLargo: this.riegoLargoMap(largoResuelto),
      horasActuales: horasActuales ?? {},
      origenActual,
      desde: req.desde,
      hasta: req.hasta,
      bloquesFiltro: req.bloques,
    });
  }

  // ------------------------------------------------------------ ETo histórico

  async etoHistorico(campoId: string): Promise<EtoHistorico> {
    const ov = await this.store.leerEto(campoId);
    return m.etoHistoricoEditable(this.datos.excel, ov.valores, ov.aniosPromedio);
  }

  async guardarEtoHistorico(campoId: string, input: EtoHistoricoInput): Promise<EtoHistorico> {
    const ov = await this.store.leerEto(campoId);
    if (input.valores) {
      for (const v of input.valores) {
        ov.valores[`${v.anio}-${String(v.mes).padStart(2, "0")}`] = v.eto;
      }
    }
    if (input.aniosPromedio) ov.aniosPromedio = [...input.aniosPromedio].sort((a, b) => a - b);
    await this.store.guardarEto(campoId, ov);
    return this.etoHistorico(campoId);
  }

  // --------------------------------------------------------- ayuda contextual

  async ayuda(campoId: string, mes?: number): Promise<AyudaContextual[]> {
    const ov = await this.store.leerAyuda(campoId);
    return m.ayudaContextual(this.datos.excel, ov.textos, mes);
  }

  async guardarAyuda(campoId: string, items: AyudaContextual[]): Promise<AyudaContextual[]> {
    const ov = await this.store.leerAyuda(campoId);
    for (const it of items) ov.textos[`${it.zona}-${it.mes}`] = it.texto;
    await this.store.guardarAyuda(campoId, ov);
    return this.ayuda(campoId);
  }

  // ------------------------------------------------------------- caudalímetro

  caudalimetro(_campoId: string, anio?: number): CaudalimetroMes[] {
    return m.caudalimetro(this.datos.excel, anio);
  }

  // ------------------------------------------------------------------ helpers

  /** Riego largo por bloque, con el override manual (§ Q proximo) ya aplicado. */
  private async riegoLargoResuelto(campoId: string) {
    const overrides = await this.store.leerRiegoLargo(campoId);
    return m.riegoLargo(this.datos.excel, overrides);
  }

  private riegoLargoMap(lista: ReturnType<typeof m.riegoLargo>) {
    const out: Record<string, { proximo: string | null; horas: number | null }> = {};
    for (const r of lista) out[r.bloqueId] = { proximo: r.proximo, horas: r.horas };
    return out;
  }

  private riegoLargoDiaSemana(
    lista: ReturnType<typeof m.riegoLargo>,
    dias: string[],
  ): Record<string, number | null> {
    const [lunes, domingo] = [dias[0], dias[6]];
    const out: Record<string, number | null> = {};
    for (const r of lista) {
      out[r.bloqueId] = r.proximo && r.proximo >= lunes && r.proximo <= domingo ? diasEntre(lunes, r.proximo) : null;
    }
    return out;
  }

  /**
   * `horas`/`origen`/`riegoLargoDia` vienen keyed por código de bloque
   * (`Bloque.id === Bloque.codigo`, ver `mappers.bloques`) — un código que no
   * pertenece al campo no se descarta en silencio (eso hacía
   * `PlanStore.guardarPlanPrisma`, ver su comentario): se rechaza acá, antes
   * de llegar al store, con un 400 explícito.
   */
  private validarBloquesDelCampo(campoId: string, codigos: string[]): void {
    const validos = new Set(m.bloques(this.datos.excel, campoId).map((b) => b.codigo));
    const invalidos = [...new Set(codigos)].filter((c) => !validos.has(c));
    if (invalidos.length) {
      throw new BadRequestException(
        `Bloque(s) inválidos para el campo ${campoId}: ${invalidos.join(", ")}`,
      );
    }
  }

  /** `horasDisponiblesPorSector` va keyed por sector — no por bloque. */
  private validarSectores(sectores: string[]): void {
    const validos = new Set(SECTORES);
    const invalidos = [...new Set(sectores)].filter((s) => !validos.has(s));
    if (invalidos.length) {
      throw new BadRequestException(`Sector(es) inválidos: ${invalidos.join(", ")}`);
    }
  }
}

// --- utilidades de forma -----------------------------------------------------

function fijar7(v: unknown, fallback: (number | null)[]): (number | null)[] {
  return Array.isArray(v) && v.length === 7 ? (v as (number | null)[]) : fallback;
}

function completar<T>(
  ids: string[],
  guardado: Record<string, T[]> | undefined,
  base: Record<string, T[]>,
): Record<string, T[]> {
  const out: Record<string, T[]> = {};
  for (const id of ids) {
    const g = guardado?.[id];
    out[id] = Array.isArray(g) && g.length === 7 ? g : base[id] ?? (new Array(7).fill(null) as T[]);
  }
  return out;
}
