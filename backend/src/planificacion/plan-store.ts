/**
 * Persistencia de lo que edita el usuario en Planificación: el plan de cada
 * semana, los overrides de ETo histórico y la ayuda contextual.
 *
 * Dos backends, elegidos en caliente:
 *   - Postgres (Prisma) si hay conexión — `plan_semana` + `plan_bloque_dia`,
 *     `eto_historico_anual` + `eto_plan_config`, `ayuda_contextual`.
 *   - si no, JSON bajo `backend/.data/` (Fase 1 sin base).
 * El fallback a archivo hace que la app funcione aunque Postgres no esté.
 * Ver PLANIFICACION_DISEÑO.md §4 y §6.
 */
import { Injectable, Logger } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { join } from "node:path";
import { PrismaService } from "../prisma/prisma.service";
import { escribirJsonAtomico, leerJson } from "../lib/archivo-atomico";
import { nuevoEstadoPostgres, postgresDisponible } from "../lib/persistencia";
import { exigirVersion } from "../lib/version";
import type { RiegoLargoOverrideValor } from "../datos/calculos";
import type {
  AnotacionCelda,
  ColorCelda,
  ConfigAuto,
  ModoAuto,
  OrigenCelda,
  RiegosSemana,
} from "../contracts";

export interface PlanGuardado {
  et0: (number | null)[];
  et0Real: (number | null)[];
  lluvia: (number | null)[];
  horas: Record<string, (number | null)[]>;
  origen: Record<string, (OrigenCelda | null)[]>;
  riegoLargoDia: Record<string, number | null>;
  config: ConfigAuto;
  anotaciones: Record<string, AnotacionCelda>;
  horasDisponiblesPorSector?: Record<string, (number | null)[]>;
  /** Solo lectura — la pone el store al leer. Ignorada si viene en un guardado. */
  actualizadoEn?: string;
}

export interface EtoOverrides {
  /** "YYYY-MM" -> valor (null = sin dato ese año). */
  valores: Record<string, number | null>;
  aniosPromedio: number[] | null; // null = default (todos >= 2023)
}

export interface AyudaOverrides {
  /** "ZONA-MES" -> texto. */
  textos: Record<string, string>;
}

// `DATA_DIR` opcional — para que los tests no escriban en el `.data/` real
// del proyecto. Sin la variable, se comporta exactamente igual que antes.
const RAIZ = process.env.DATA_DIR ?? join(__dirname, "..", "..", ".data");
const claveArchivo = (s: string) => s.replace(/[^\w.-]/g, "_");
const nulos = <T>(): T[] => new Array(7).fill(null) as T[];
const aJson = (r: RiegosSemana | null | undefined) =>
  r ? { oriente: r.oriente, poniente: r.poniente, maxSecos: r.maxSecos, ...(r.bloques && { bloques: r.bloques }) } : Prisma.DbNull;
/** JSON de la columna -> riegos por semana; null si no tiene la forma esperada (la API no la deja guardar así). */
const aRiegosSemana = (v: unknown): RiegosSemana | null => {
  const r = v as RiegosSemana | null;
  const entre = (n: unknown, max: number) => Number.isInteger(n) && (n as number) >= 1 && (n as number) <= max;
  if (!r || !entre(r.oriente, 7) || !entre(r.poniente, 7) || !entre(r.maxSecos, 6)) return null;
  const bloques = Object.entries(r.bloques ?? {}).filter(([, n]) => entre(n, 7));
  return { oriente: r.oriente, poniente: r.poniente, maxSecos: r.maxSecos, ...(bloques.length && { bloques: Object.fromEntries(bloques) }) };
};
const a7 = <T>(v: unknown): (T | null)[] => {
  const arr = Array.isArray(v) ? (v as (T | null)[]) : [];
  return Array.from({ length: 7 }, (_, i) => arr[i] ?? null);
};

/** JSON de la columna -> `Record<sector, 7 valores>`; tolera null/forma rara. */
const horasDisponibles = (v: unknown): Record<string, (number | null)[]> => {
  const out: Record<string, (number | null)[]> = {};
  if (v && typeof v === "object" && !Array.isArray(v)) {
    for (const [sector, arr] of Object.entries(v as Record<string, unknown>)) out[sector] = a7<number>(arr);
  }
  return out;
};

@Injectable()
export class PlanStore {
  private readonly log = new Logger(PlanStore.name);
  private readonly estado = nuevoEstadoPostgres();

  constructor(private readonly prisma: PrismaService) {}

  private conPrisma(): Promise<boolean> {
    return postgresDisponible(this.prisma, this.estado, this.log, 'Planificación');
  }

  /** UUID del campo a partir de su código estable (ej. "la-redonda"). */
  /**
   * Sin fallback a `findFirst()`: un `campoId` que no matchea (typo, campo
   * borrado) debe devolver null, no operar sobre el primer campo que
   * encuentre — eso era cross-tenant silencioso. `CampoAccessGuard` ya
   * rechaza `campoId` inexistente antes de llegar acá; esto es la segunda
   * barrera, directa en el store.
   */
  private async campoUuid(campoId: string): Promise<string | null> {
    const campo = await this.prisma.campo.findUnique({ where: { codigo: campoId } });
    return campo?.id ?? null;
  }

  // --- archivo -----------------------------------------------------------------
  private leerArchivo<T>(rel: string, fallback: T): T {
    return leerJson(join(RAIZ, rel), fallback);
  }
  private escribirArchivo(rel: string, data: unknown): void {
    escribirJsonAtomico(join(RAIZ, rel), data);
  }
  private archivoPlan = (campoId: string, lunes: string) =>
    join("planes", `${claveArchivo(campoId)}__${claveArchivo(lunes)}.json`);

  // ------------------------------------------------------------- plan semana
  async leerPlan(campoId: string, lunes: string): Promise<PlanGuardado | null> {
    if (await this.conPrisma()) {
      const uuid = await this.campoUuid(campoId);
      if (uuid) return this.leerPlanPrisma(uuid, lunes);
    }
    return this.leerArchivo<PlanGuardado | null>(this.archivoPlan(campoId, lunes), null);
  }

  /** Los días por semana de la última semana planificada así (null = nunca, o en modo archivo). */
  async ultimosRiegosSemana(campoId: string): Promise<RiegosSemana | null> {
    const uuid = (await this.conPrisma()) ? await this.campoUuid(campoId) : null;
    if (!uuid) return null;
    const p = await this.prisma.planSemana.findFirst({
      where: { campoId: uuid, modo: "semanal", riegosSemana: { not: Prisma.DbNull } },
      orderBy: { lunes: "desc" },
      select: { riegosSemana: true },
    });
    return aRiegosSemana(p?.riegosSemana);
  }

  /** Devuelve la versión que quedó escrita (sin ella en modo archivo). */
  async guardarPlan(campoId: string, lunes: string, plan: PlanGuardado, siVersion?: string): Promise<string | undefined> {
    if (await this.conPrisma()) {
      const uuid = await this.campoUuid(campoId);
      if (uuid) return this.guardarPlanPrisma(uuid, lunes, plan, siVersion);
    }
    // El fallback de archivo no implementa bloqueo optimista (un solo
    // archivo, un solo proceso de dev) — `siVersion` se ignora acá a
    // propósito. Ver limitación documentada en AUDITORIA-ESCALABILIDAD.md.
    this.escribirArchivo(this.archivoPlan(campoId, lunes), plan);
    return undefined;
  }

  private async leerPlanPrisma(campoUuid: string, lunes: string): Promise<PlanGuardado | null> {
    const header = await this.prisma.planSemana.findUnique({
      where: { campoId_lunes: { campoId: campoUuid, lunes: new Date(lunes) } },
      select: {
        id: true,
        modo: true,
        frecuenciaDias: true,
        riegosSemana: true,
        et0: true,
        et0Real: true,
        lluvia: true,
        horasDisponiblesPorSector: true,
        actualizadoEn: true,
        celdas: { include: { bloque: { select: { codigo: true } } } },
      },
    });
    if (!header) return null;

    const horas: Record<string, (number | null)[]> = {};
    const origen: Record<string, (OrigenCelda | null)[]> = {};
    const riegoLargoDia: Record<string, number | null> = {};
    const anotaciones: Record<string, AnotacionCelda> = {};

    for (const c of header.celdas) {
      const code = c.bloque.codigo;
      (horas[code] ??= nulos())[c.dia] = c.horas != null ? Number(c.horas) : null;
      (origen[code] ??= nulos<OrigenCelda | null>())[c.dia] = (c.origen as OrigenCelda) ?? null;
      if (c.riegoLargo) riegoLargoDia[code] = c.dia;
      if (c.color || c.nota) {
        anotaciones[`${code}|${c.dia}`] = { color: (c.color as ColorCelda) ?? null, nota: c.nota };
      }
    }

    return {
      et0: a7<number>(header.et0),
      et0Real: a7<number>(header.et0Real),
      lluvia: a7<number>(header.lluvia),
      horas,
      origen,
      riegoLargoDia,
      config: {
        modo: header.modo as ModoAuto,
        frecuenciaDias: header.frecuenciaDias,
        riegosSemana: aRiegosSemana(header.riegosSemana),
      },
      anotaciones,
      horasDisponiblesPorSector: horasDisponibles(header.horasDisponiblesPorSector),
      actualizadoEn: header.actualizadoEn.toISOString(),
    };
  }

  private async guardarPlanPrisma(
    campoUuid: string,
    lunes: string,
    plan: PlanGuardado,
    siVersion?: string,
  ): Promise<string> {
    // TODO el guardado va en UNA transacción, serializada por semana con un candado
    // de la base: antes, dos guardados simultáneos de la misma semana se pisaban a
    // mitad de camino (uno borraba las celdas mientras el otro las insertaba) y el
    // perdedor recibía un 409 que no era un conflicto real. Con el candado, el
    // segundo espera su turno: sin versión, gana el último; con versión, la
    // comprobación y la escritura son atómicas.
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${campoUuid}), hashtext(${lunes}))`;

        // Bloqueo optimista: si el cliente mandó la versión que vio al leer, y ya
        // hay un plan guardado con OTRA `actualizadoEn`, alguien más guardó esta
        // semana en el medio — se rechaza en vez de pisarlo en silencio.
        if (siVersion) {
          const actual = await tx.planSemana.findUnique({
            where: { campoId_lunes: { campoId: campoUuid, lunes: new Date(lunes) } },
            select: { actualizadoEn: true },
          });
          exigirVersion(actual?.actualizadoEn, siVersion, "Esta semana");
        }

        const bloques = await tx.bloque.findMany({
          where: { campoId: campoUuid },
          select: { id: true, codigo: true },
        });
        const uuidByCode = new Map(bloques.map((b) => [b.codigo, b.id]));

        const header = await tx.planSemana.upsert({
          where: { campoId_lunes: { campoId: campoUuid, lunes: new Date(lunes) } },
          create: {
            campoId: campoUuid,
            lunes: new Date(lunes),
            modo: plan.config.modo,
            frecuenciaDias: plan.config.frecuenciaDias,
            riegosSemana: aJson(plan.config.riegosSemana),
            et0: plan.et0,
            et0Real: plan.et0Real,
            lluvia: plan.lluvia,
            horasDisponiblesPorSector: plan.horasDisponiblesPorSector ?? {},
          },
          update: {
            modo: plan.config.modo,
            frecuenciaDias: plan.config.frecuenciaDias,
            // Sin el dato en el pedido (pestañas abiertas de antes) queda lo que había.
            riegosSemana: plan.config.riegosSemana === undefined ? undefined : aJson(plan.config.riegosSemana),
            et0: plan.et0,
            et0Real: plan.et0Real,
            lluvia: plan.lluvia,
            horasDisponiblesPorSector: plan.horasDisponiblesPorSector ?? {},
          },
        });

        // Todas las (code, dia) con algún contenido.
        const claves = new Set<string>();
        for (const code of Object.keys(plan.horas)) {
          for (let d = 0; d < 7; d++) claves.add(`${code}|${d}`);
        }
        for (const k of Object.keys(plan.anotaciones)) claves.add(k);
        for (const [code, d] of Object.entries(plan.riegoLargoDia)) {
          if (d != null) claves.add(`${code}|${d}`);
        }

        const celdas: {
          planId: string;
          bloqueId: string;
          dia: number;
          horas: number | null;
          origen: string | null;
          riegoLargo: boolean;
          color: string | null;
          nota: string;
        }[] = [];

        for (const clave of claves) {
          const i = clave.lastIndexOf("|");
          const code = clave.slice(0, i);
          const dia = Number(clave.slice(i + 1));
          const bloqueId = uuidByCode.get(code);
          if (!bloqueId || !Number.isInteger(dia) || dia < 0 || dia > 6) continue;

          const h = plan.horas[code]?.[dia] ?? null;
          const o = plan.origen[code]?.[dia] ?? null;
          const rl = plan.riegoLargoDia[code] === dia;
          const anot = plan.anotaciones[clave];
          const color = anot?.color ?? null;
          const nota = anot?.nota ?? "";

          if (h == null && o == null && !rl && !color && !nota) continue;
          celdas.push({ planId: header.id, bloqueId, dia, horas: h, origen: o, riegoLargo: rl, color, nota });
        }

        await tx.planBloqueDia.deleteMany({ where: { planId: header.id } });
        if (celdas.length) await tx.planBloqueDia.createMany({ data: celdas });
        return header.actualizadoEn.toISOString();
      },
      { maxWait: 10_000, timeout: 30_000 },
    );
  }

  // ---------------------------------------------------------- ETo histórico
  async leerEto(campoId: string): Promise<EtoOverrides> {
    if (await this.conPrisma()) {
      const uuid = await this.campoUuid(campoId);
      if (uuid) {
        const [filas, cfg] = await Promise.all([
          this.prisma.etoHistoricoAnual.findMany({ where: { campoId: uuid } }),
          this.prisma.etoPlanConfig.findUnique({ where: { campoId: uuid } }),
        ]);
        const valores: Record<string, number | null> = {};
        for (const f of filas) {
          valores[`${f.anio}-${String(f.mes).padStart(2, "0")}`] = Number(f.etoMm);
        }
        return {
          valores,
          aniosPromedio: cfg && cfg.aniosPromedio.length ? cfg.aniosPromedio : null,
        };
      }
    }
    return this.leerArchivo<EtoOverrides>(join("eto-historico", `${claveArchivo(campoId)}.json`), {
      valores: {},
      aniosPromedio: null,
    });
  }

  async guardarEto(campoId: string, ov: EtoOverrides): Promise<void> {
    if (await this.conPrisma()) {
      const uuid = await this.campoUuid(campoId);
      if (uuid) {
        for (const [key, val] of Object.entries(ov.valores)) {
          const [anio, mes] = key.split("-").map(Number);
          if (val == null) {
            await this.prisma.etoHistoricoAnual.deleteMany({ where: { campoId: uuid, anio, mes } });
          } else {
            await this.prisma.etoHistoricoAnual.upsert({
              where: { campoId_anio_mes: { campoId: uuid, anio, mes } },
              create: { campoId: uuid, anio, mes, etoMm: val },
              update: { etoMm: val },
            });
          }
        }
        if (ov.aniosPromedio) {
          await this.prisma.etoPlanConfig.upsert({
            where: { campoId: uuid },
            create: { campoId: uuid, aniosPromedio: ov.aniosPromedio },
            update: { aniosPromedio: ov.aniosPromedio },
          });
        }
        return;
      }
    }
    this.escribirArchivo(join("eto-historico", `${claveArchivo(campoId)}.json`), ov);
  }

  // -------------------------------------------------------- ayuda contextual
  async leerAyuda(campoId: string): Promise<AyudaOverrides> {
    if (await this.conPrisma()) {
      const uuid = await this.campoUuid(campoId);
      if (uuid) {
        const filas = await this.prisma.ayudaContextual.findMany({ where: { campoId: uuid } });
        const textos: Record<string, string> = {};
        for (const f of filas) textos[`${f.zona}-${f.mes}`] = f.texto;
        return { textos };
      }
    }
    return this.leerArchivo<AyudaOverrides>(join("ayuda", `${claveArchivo(campoId)}.json`), {
      textos: {},
    });
  }

  async guardarAyuda(campoId: string, ov: AyudaOverrides): Promise<void> {
    if (await this.conPrisma()) {
      const uuid = await this.campoUuid(campoId);
      if (uuid) {
        for (const [key, texto] of Object.entries(ov.textos)) {
          const i = key.lastIndexOf("-");
          const zona = key.slice(0, i);
          const mes = Number(key.slice(i + 1));
          await this.prisma.ayudaContextual.upsert({
            where: { campoId_zona_mes: { campoId: uuid, zona, mes } },
            create: { campoId: uuid, zona, mes, texto },
            update: { texto },
          });
        }
        return;
      }
    }
    this.escribirArchivo(join("ayuda", `${claveArchivo(campoId)}.json`), ov);
  }

  // ------------------------------------------------------------- riego largo
  /** bloqueId (código) -> override manual (ver `RiegoLargoOverrideValor`). */
  async leerRiegoLargo(campoId: string): Promise<Record<string, RiegoLargoOverrideValor>> {
    if (await this.conPrisma()) {
      const uuid = await this.campoUuid(campoId);
      if (uuid) {
        const filas = await this.prisma.riegoLargoOverride.findMany({
          where: { campoId: uuid },
          include: { bloque: { select: { codigo: true } } },
        });
        const out: Record<string, RiegoLargoOverrideValor> = {};
        for (const f of filas) {
          out[f.bloque.codigo] = {
            proximo: f.proximo ? f.proximo.toISOString().slice(0, 10) : null,
            frecuenciaDias: f.frecuenciaDias,
          };
        }
        return out;
      }
    }
    return this.leerArchivo<Record<string, RiegoLargoOverrideValor>>(
      join("riego-largo", `${claveArchivo(campoId)}.json`),
      {},
    );
  }

  /**
   * Aplica un patch parcial: una clave ausente en `patch` deja ese campo
   * como estaba, `null` explícito lo borra (vuelve al calculado/default). Si
   * después de aplicarlo ambos campos quedan en null, se borra la fila.
   */
  async guardarRiegoLargo(campoId: string, bloqueId: string, patch: RiegoLargoOverrideValor): Promise<void> {
    if (await this.conPrisma()) {
      const uuid = await this.campoUuid(campoId);
      if (uuid) {
        const bloque = await this.prisma.bloque.findUnique({
          where: { campoId_codigo: { campoId: uuid, codigo: bloqueId } },
          select: { id: true },
        });
        if (!bloque) return;
        const actual = await this.prisma.riegoLargoOverride.findUnique({
          where: { campoId_bloqueId: { campoId: uuid, bloqueId: bloque.id } },
        });
        const proximo = "proximo" in patch ? patch.proximo ?? null : (actual?.proximo?.toISOString().slice(0, 10) ?? null);
        const frecuenciaDias = "frecuenciaDias" in patch ? patch.frecuenciaDias ?? null : (actual?.frecuenciaDias ?? null);
        if (proximo == null && frecuenciaDias == null) {
          await this.prisma.riegoLargoOverride
            .delete({ where: { campoId_bloqueId: { campoId: uuid, bloqueId: bloque.id } } })
            .catch(() => undefined);
        } else {
          await this.prisma.riegoLargoOverride.upsert({
            where: { campoId_bloqueId: { campoId: uuid, bloqueId: bloque.id } },
            create: { campoId: uuid, bloqueId: bloque.id, proximo: proximo ? new Date(proximo) : null, frecuenciaDias },
            update: { proximo: proximo ? new Date(proximo) : null, frecuenciaDias },
          });
        }
        return;
      }
    }
    const rel = join("riego-largo", `${claveArchivo(campoId)}.json`);
    const ov = this.leerArchivo<Record<string, RiegoLargoOverrideValor>>(rel, {});
    const actual = ov[bloqueId] ?? {};
    const proximo = "proximo" in patch ? patch.proximo ?? null : (actual.proximo ?? null);
    const frecuenciaDias = "frecuenciaDias" in patch ? patch.frecuenciaDias ?? null : (actual.frecuenciaDias ?? null);
    if (proximo == null && frecuenciaDias == null) delete ov[bloqueId];
    else ov[bloqueId] = { proximo, frecuenciaDias };
    this.escribirArchivo(rel, ov);
  }
}
