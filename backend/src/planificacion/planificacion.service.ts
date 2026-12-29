import { BadRequestException, Inject, Injectable } from "@nestjs/common";
import { FUENTE_DATOS, type FuenteDatos } from "../datos/fuente-datos";
import * as c from "../datos/calculos";
import { generarPlanAuto, type BloqueAuto } from "./plan-auto.logic";
import { PlanStore, type PlanGuardado } from "./plan-store";
import { SECTORES, zonaDe } from "../contracts";
import { diasEntre, diasSemana, hoyLocal, lunesDe, sumarDias } from "../lib/fecha";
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
  RiegoLargoBloque,
  RiegosSemana,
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
    @Inject(FUENTE_DATOS) private readonly fuente: FuenteDatos,
    private readonly store: PlanStore,
  ) {}

  /** Punto de partida de la semana: ETo teórico/real, lluvia y riego real registrado. */
  async semana(campoId: string, lunesRaw: string): Promise<SemanaDatos> {
    const dias = diasSemana(lunesDe(lunesRaw));
    const [bloques, clima, registro, eto] = await Promise.all([
      this.fuente.bloques(campoId),
      this.fuente.clima(campoId, dias[0], dias[6]),
      this.fuente.registroDiario(campoId, dias[0], dias[6]),
      this.fuente.etoHistorico(campoId),
    ]);
    return c.semanaDatos(dias[0], bloques, clima, registro, eto);
  }

  /** Indicadores del mes (o el último con riego) y acumulado de su temporada (mayo→abril). */
  async resumen(campoId: string, anioMes?: string): Promise<ResumenCampo> {
    const meses = await this.fuente.mesesConRegistro(campoId);
    const mes = anioMes ?? meses[meses.length - 1]?.anioMes ?? hoyLocal().slice(0, 7);
    const { desde, hasta } = c.temporadaDe(`${mes}-01`);
    const [mensual, bloques, plantillas, eto, caudal, ultimosLargos] = await Promise.all([
      this.fuente.registroMensual(campoId, desde, hasta),
      this.fuente.bloques(campoId),
      this.fuente.plantillas(campoId),
      this.fuente.etoHistorico(campoId),
      // Solo los dos años calendario que toca la temporada (mayo→abril), no todo el historial.
      Promise.all([Number(desde.slice(0, 4)), Number(hasta.slice(0, 4))].map((a) => this.fuente.caudalimetro(campoId, a))).then(
        (partes) => partes.flat(),
      ),
      this.fuente.ultimosRiegosLargos(campoId),
    ]);
    const caudalimetro = caudal.filter((x) => {
      const am = `${x.anio}-${String(x.mes).padStart(2, "0")}`;
      return am >= desde.slice(0, 7) && am <= hasta.slice(0, 7);
    });
    return c.resumen({ campoId, anioMes: mes, mensual, bloques, plantillas, eto, caudalimetro, ultimosLargos });
  }

  // ------------------------------------------------------------- plan semana

  async planSemana(campoId: string, lunesRaw: string): Promise<PlanSemana> {
    // Consultas independientes en paralelo: es la ruta más usada (la grilla pide
    // varias semanas y cada autoguardado devuelve la semana recalculada).
    const lunes = lunesDe(lunesRaw);
    const [prefill, bloques, guardado, largoResuelto] = await Promise.all([
      this.semana(campoId, lunes),
      this.fuente.bloques(campoId),
      this.store.leerPlan(campoId, lunes),
      this.riegoLargoResuelto(campoId),
    ]);
    const { dias } = prefill;
    const ids = bloques.map((b) => b.id);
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
    await this.validarBloquesDelCampo(campoId, [
      ...Object.keys(input.horas),
      ...Object.keys(input.origen),
      ...Object.keys(input.riegoLargoDia),
    ]);
    this.validarSectores(Object.keys(input.horasDisponiblesPorSector ?? {}));
    const lunes = lunesDe(input.lunes);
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
    const version = await this.store.guardarPlan(campoId, lunes, plan, input.siVersion);
    const semana = await this.planSemana(campoId, lunes);
    // La versión que se devuelve es la que ESTE guardado escribió: si otro guardó justo después, el
    // próximo guardado de este cliente choca (409) en vez de pisarlo.
    return version ? { ...semana, actualizadoEn: version } : semana;
  }

  ultimosRiegosSemana(campoId: string): Promise<RiegosSemana | null> {
    return this.store.ultimosRiegosSemana(campoId);
  }

  // --------------------------------------------------------------- automático

  async auto(campoId: string, req: AutoPlanRequest): Promise<AutoPlanResultado> {
    const semana = await this.semana(campoId, req.lunes);
    const { lunes, dias } = semana;
    const [bloques, plantillas] = await Promise.all([this.fuente.bloques(campoId), this.fuente.plantillas(campoId)]);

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
        horasActuales = semana.horas;
      }
    }

    const eto = await this.etoHistorico(campoId);

    // Ancla: último riego real + último riego planificado la semana anterior
    // (así planificar semana tras semana encadena la frecuencia).
    const ultimoRiego = await this.fuente.ultimoRiegoPrevio(campoId, lunes);
    // Al planificar varias semanas de una vez, la anterior viene en el pedido: lo guardado todavía es lo de antes.
    const horasPrevias = req.horasPrevias ?? (await this.store.leerPlan(campoId, sumarDias(lunes, -7)))?.horas;
    if (horasPrevias) {
      const prevDias = Array.from({ length: 7 }, (_, i) => sumarDias(lunes, -7 + i));
      for (const b of bloques) {
        const h = horasPrevias[b.id];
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

    // Sin plantilla de reposición (sector Clonal) no hay % ni demanda mensual con
    // qué repartir riegos: el automático no los toca, se planifican a mano.
    const bloquesAuto: BloqueAuto[] = bloques.flatMap((b) => {
      const zona = zonaDe(b);
      return zona ? [{ id: b.id, zona, sector: b.sector, caudalLs: b.caudalLs, mmPorRiego: b.mmPorRiego, horasNormales: b.horasNormales ?? 2 }] : [];
    });

    const largoResuelto = await this.riegoLargoResuelto(campoId);

    return generarPlanAuto({
      dias,
      modo: req.modo,
      frecuenciaDias: req.frecuenciaDias ?? 2,
      riegosSemana: req.riegosSemana,
      bloques: bloquesAuto,
      pctReposicion: c.pctReposicionPorZona(plantillas),
      etoDia: (iso) => c.etoDiaRef(eto, iso),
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

  /** Postgres: la tabla `eto_historico_anual` ES el histórico (las ediciones se escriben ahí mismo). */
  etoHistorico(campoId: string): Promise<EtoHistorico> {
    return this.fuente.etoHistorico(campoId);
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
    this.fuente.invalidar?.(campoId);
    return this.etoHistorico(campoId);
  }

  // --------------------------------------------------------- ayuda contextual

  async ayuda(campoId: string, mes?: number): Promise<AyudaContextual[]> {
    const [base, ov] = await Promise.all([this.fuente.ayudaBase(campoId), this.store.leerAyuda(campoId)]);
    return c.ayudaContextual(base, ov.textos, mes);
  }

  async guardarAyuda(campoId: string, items: AyudaContextual[]): Promise<AyudaContextual[]> {
    const ov = await this.store.leerAyuda(campoId);
    for (const it of items) ov.textos[`${it.zona}-${it.mes}`] = it.texto;
    await this.store.guardarAyuda(campoId, ov);
    return this.ayuda(campoId);
  }

  // ------------------------------------------------------------- caudalímetro

  caudalimetro(campoId: string, anio?: number): Promise<CaudalimetroMes[]> {
    return this.fuente.caudalimetro(campoId, anio);
  }

  // ------------------------------------------------------------------ helpers

  /** Riego largo por bloque, con el override manual (§ Q proximo) ya aplicado. */
  private async riegoLargoResuelto(campoId: string) {
    const [bloques, ultimos, overrides] = await Promise.all([
      this.fuente.bloques(campoId),
      this.fuente.ultimosRiegosLargos(campoId),
      this.store.leerRiegoLargo(campoId),
    ]);
    return c.riegoLargo(bloques.map((b) => b.codigo), ultimos, overrides);
  }

  private riegoLargoMap(lista: RiegoLargoBloque[]) {
    const out: Record<string, { proximo: string | null; horas: number | null }> = {};
    for (const r of lista) out[r.bloqueId] = { proximo: r.proximo, horas: r.horas };
    return out;
  }

  private riegoLargoDiaSemana(
    lista: RiegoLargoBloque[],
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
  private async validarBloquesDelCampo(campoId: string, codigos: string[]): Promise<void> {
    const validos = new Set((await this.fuente.bloques(campoId)).map((b) => b.codigo));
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
