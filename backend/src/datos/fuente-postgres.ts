import { Injectable } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import type {
  AyudaContextual,
  Bloque,
  Campo,
  CaudalimetroMes,
  ClimaDia,
  EtoHistorico,
  MesRegistro,
  Plantilla,
  RegistroDia,
  RegistroMes,
} from "../contracts";
import { ETO_PRIMER_ANIO, MESES_TEMPORADA, NOMBRE_MES, etoHistoricoEditable, mesesEtoVacios, type UltimoLargo } from "./calculos";
import { hoyLocal } from "../lib/fecha";
import type { FuenteDatos } from "./fuente-datos";

/** Datos de referencia (cambian muy poco): caché corta por proceso. Las series de tiempo nunca se cachean. */
const TTL_MS = 60_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const num = (d: Prisma.Decimal | number | null | undefined) => (d == null ? null : Number(d));
const orden = (mes: number) => MESES_TEMPORADA.indexOf(mes);

interface Cache<T> {
  valor: T;
  vence: number;
}

@Injectable()
export class FuentePostgres implements FuenteDatos {
  private readonly cache = new Map<string, Cache<unknown>>();

  constructor(private readonly prisma: PrismaService) {}

  private async cacheado<T>(clave: string, cargar: () => Promise<T>): Promise<T> {
    const c = this.cache.get(clave);
    if (c && c.vence > Date.now()) return c.valor as T;
    const valor = await cargar();
    this.cache.set(clave, { valor, vence: Date.now() + TTL_MS });
    return valor;
  }

  /** UUID del campo por su código (null si no existe). */
  private uuid(campoId: string): Promise<string | null> {
    return this.cacheado(`uuid:${campoId}`, async () => {
      const c = await this.prisma.campo.findUnique({ where: { codigo: campoId }, select: { id: true } });
      return c?.id ?? null;
    });
  }

  campos(): Promise<Campo[]> {
    return this.cacheado("campos", async () => {
      const filas = await this.prisma.campo.findMany({ orderBy: { nombre: "asc" }, select: { codigo: true, nombre: true } });
      return filas.map((c) => ({ id: c.codigo, nombre: c.nombre }));
    });
  }

  bloques(campoId: string): Promise<Bloque[]> {
    return this.cacheado(`bloques:${campoId}`, async () => {
      const uuid = await this.uuid(campoId);
      if (!uuid) return [];
      const filas = await this.prisma.bloque.findMany({
        where: { campoId: uuid, activo: true },
        orderBy: [{ sector: "asc" }, { orientacion: "asc" }, { codigo: "asc" }],
      });
      return filas.map((b) => {
        const pp = num(b.precipitacionSistemaMmh) ?? 0;
        const horas = num(b.horasNormales);
        return {
          id: b.codigo,
          codigo: b.codigo,
          campoId,
          sector: b.sector,
          orientacion: b.orientacion === "O" ? "O" : b.orientacion === "P" ? "P" : null,
          especie: b.especie ?? "",
          variedad: b.variedad ?? "",
          anioPlantacion: b.anioPlantacion,
          superficieHa: num(b.superficieHa),
          ppSistemaMmh: pp,
          horasNormales: horas,
          mmPorRiego: Math.round(pp * (horas ?? 0) * 1000) / 1000,
          caudalLs: num(b.caudalLtsSeg) ?? 0,
        } satisfies Bloque;
      });
    });
  }

  async plantillas(campoId: string): Promise<Plantilla[]> {
    const filas = await this.cacheado(`plantillas:${campoId}`, async () => {
      const uuid = await this.uuid(campoId);
      if (!uuid) return [];
      return this.prisma.plantillaRiego.findMany({ where: { campoId: uuid }, include: { meses: true } });
    });
    const eto = await this.etoHistorico(campoId);
    const etoMes = new Map(eto.meses.map((m) => [m.mesNum, m.promedio ?? 0]));
    return (["ORIENTE", "CENTRO", "PONIENTE"] as const)
      .map((clave) => filas.find((p) => p.clave === clave))
      .filter((p): p is (typeof filas)[number] => !!p)
      .map((p) => ({
        id: p.clave!,
        campoId,
        nombre: p.nombre,
        meses: [...p.meses]
          .sort((a, b) => orden(a.mes) - orden(b.mes))
          .map((m) => ({
            mes: NOMBRE_MES[m.mes - 1],
            mesNum: m.mes,
            estadoFenologico: m.estadoFenologico,
            pctReposicion: Number(m.pctReposicion),
            mmRiego: Number(m.mmRiegoBase),
            riegosLargos: m.riegosLargos ?? "",
            etoHistorico: etoMes.get(m.mes) ?? 0,
          })),
      }));
  }

  invalidar(campoId: string): void {
    for (const k of [...this.cache.keys()]) if (k.endsWith(`:${campoId}`)) this.cache.delete(k);
  }

  /**
   * Cacheado (lo pide cada semana de la grilla); al editarlo desde la app se
   * invalida al instante (`invalidar`). Otra instancia de la API lo ve en ≤ 60 s.
   */
  etoHistorico(campoId: string): Promise<EtoHistorico> {
    return this.cacheado(`eto:${campoId}`, () => this.leerEto(campoId));
  }

  private async leerEto(campoId: string): Promise<EtoHistorico> {
    const uuid = await this.uuid(campoId);
    if (!uuid) return etoHistoricoEditable(mesesEtoVacios());
    const [filas, cfg] = await Promise.all([
      this.prisma.etoHistoricoAnual.findMany({ where: { campoId: uuid } }),
      this.prisma.etoPlanConfig.findUnique({ where: { campoId: uuid } }),
    ]);
    const valores = Object.fromEntries(filas.map((f) => [`${f.anio}-${String(f.mes).padStart(2, "0")}`, Number(f.etoMm)]));
    // Columnas continuas: del primer año de la planilla al último año completo.
    const anios = filas.map((f) => f.anio);
    const desde = Math.min(ETO_PRIMER_ANIO, ...anios);
    const hasta = Math.max(Number(hoyLocal().slice(0, 4)) - 1, ...anios);
    return etoHistoricoEditable(mesesEtoVacios(desde, hasta), valores, cfg?.aniosPromedio.length ? cfg.aniosPromedio : null);
  }

  async ayudaBase(campoId: string): Promise<AyudaContextual[]> {
    const pls = await this.cacheado(`plantillas:${campoId}`, async () => {
      const uuid = await this.uuid(campoId);
      if (!uuid) return [];
      return this.prisma.plantillaRiego.findMany({ where: { campoId: uuid }, include: { meses: true } });
    });
    const out: AyudaContextual[] = [];
    for (const zona of ["ORIENTE", "PONIENTE"] as const) {
      const p = pls.find((x) => x.clave === zona);
      for (const m of [...(p?.meses ?? [])].sort((a, b) => orden(a.mes) - orden(b.mes))) {
        out.push({ zona, mes: m.mes, texto: m.observaciones ?? "" });
      }
    }
    return out;
  }

  private rango(desde?: string, hasta?: string): Prisma.DateTimeFilter | undefined {
    if (!desde && !hasta) return undefined;
    return { ...(desde ? { gte: new Date(desde) } : {}), ...(hasta ? { lte: new Date(hasta) } : {}) };
  }

  async clima(campoId: string, desde?: string, hasta?: string): Promise<ClimaDia[]> {
    const uuid = await this.uuid(campoId);
    if (!uuid) return [];
    const filas = await this.prisma.climaDiario.findMany({
      where: { campoId: uuid, fecha: this.rango(desde, hasta) },
      orderBy: { fecha: "asc" },
      select: { fecha: true, eto: true, precipitacionMm: true },
    });
    return filas.map((c) => ({ fecha: iso(c.fecha), eto: num(c.eto) || null, precipitacionMm: num(c.precipitacionMm) }));
  }

  async registroDiario(campoId: string, desde?: string, hasta?: string): Promise<RegistroDia[]> {
    const uuid = await this.uuid(campoId);
    if (!uuid) return [];
    const filas = await this.prisma.registroRiego.findMany({
      where: { bloque: { campoId: uuid }, fecha: this.rango(desde, hasta) },
      select: { fecha: true, horasRiego: true, bloque: { select: { codigo: true } } },
      orderBy: { fecha: "asc" },
    });
    return filas
      .map((r) => ({ fecha: iso(r.fecha), bloqueId: r.bloque.codigo, horasRiego: Number(r.horasRiego) }))
      .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.bloqueId.localeCompare(b.bloqueId));
  }

  /**
   * Totales por bloque y mes desde `registro_riego_mes` (resumen que mantiene un
   * trigger): no agrega días, así no crece con el historial. El caudalímetro se
   * busca por su clave (bloque, año, mes).
   */
  async registroMensual(campoId: string, desde?: string, hasta?: string): Promise<RegistroMes[]> {
    const uuid = await this.uuid(campoId);
    if (!uuid) return [];
    const d = new Date(`${(desde ?? "1900-01-01").slice(0, 7)}-01`);
    const h = new Date(hasta ?? "2999-12-31");
    const filas = await this.prisma.$queryRaw<
      { codigo: string; anio_mes: string; horas: number; dias: number; pp: number | null; ha: number | null; m3: number | null }[]
    >`
      SELECT b.codigo,
             to_char(rm.mes, 'YYYY-MM') AS anio_mes,
             rm.horas::float8 AS horas,
             rm.dias_regados AS dias,
             b.precipitacion_sistema_mmh::float8 AS pp,
             b.superficie_ha::float8 AS ha,
             c.m3_reales::float8 AS m3
      FROM bloques b
      CROSS JOIN LATERAL (
        SELECT mes, horas, dias_regados FROM registro_riego_mes
        WHERE bloque_id = b.id AND mes BETWEEN ${d} AND ${h} OFFSET 0) rm
      LEFT JOIN caudalimetro_mensual c
        -- ::smallint: sin el casteo el tipo no calza y Postgres no usa la clave (bloque, año, mes).
        ON c.bloque_id = b.id AND c.anio = EXTRACT(YEAR FROM rm.mes)::smallint AND c.mes = EXTRACT(MONTH FROM rm.mes)::smallint
      WHERE b.campo_id = ${uuid}::uuid
      ORDER BY anio_mes, b.codigo`;
    return filas.map((f) => {
      const mmAplicados = Math.round(f.horas * (f.pp ?? 2.67) * 100) / 100;
      return {
        bloqueId: f.codigo,
        anioMes: f.anio_mes,
        horas: Math.round(f.horas * 100) / 100,
        diasRegados: f.dias,
        mmAplicados,
        m3Teoricos: f.ha != null ? Math.round(mmAplicados * f.ha * 100) / 10 : null,
        m3Reales: f.m3,
      };
    });
  }

  async mesesConRegistro(campoId: string): Promise<MesRegistro[]> {
    const uuid = await this.uuid(campoId);
    if (!uuid) return [];
    const filas = await this.prisma.$queryRaw<{ anio_mes: string; bloques: number; horas: number }[]>`
      SELECT to_char(rm.mes, 'YYYY-MM') AS anio_mes,
             COUNT(*) FILTER (WHERE rm.dias_regados > 0)::int AS bloques,
             SUM(rm.horas)::float8 AS horas
      -- LATERAL + OFFSET 0: fuerza leer por bloque con la clave primaria, solo
      -- las filas de este campo (sin eso Postgres recorre el resumen de todos).
      FROM bloques b CROSS JOIN LATERAL (
        SELECT mes, horas, dias_regados FROM registro_riego_mes WHERE bloque_id = b.id OFFSET 0) rm
      WHERE b.campo_id = ${uuid}::uuid
      GROUP BY rm.mes ORDER BY rm.mes`;
    return filas.map((f) => ({ anioMes: f.anio_mes, bloquesConRiego: f.bloques, horas: Math.round(f.horas * 100) / 100 }));
  }

  async ultimosRiegosLargos(campoId: string): Promise<Record<string, UltimoLargo>> {
    const uuid = await this.uuid(campoId);
    const out: Record<string, UltimoLargo> = {};
    for (const b of await this.bloques(campoId)) out[b.codigo] = { ultimo: null, horas: null };
    if (!uuid) return out;
    // Por bloque, recorriendo el índice (bloque, fecha) hacia atrás hasta el
    // primer riego largo: no depende del tamaño del historial. Solo hasta hoy:
    // un riego real no tiene fecha futura (los datos de prueba se fechan en 2040).
    const hoy = hoyLocal();
    const filas = await this.prisma.$queryRaw<{ codigo: string; fecha: Date; horas: number }[]>`
      SELECT b.codigo, u.fecha, u.horas_riego::float8 AS horas
      FROM bloques b CROSS JOIN LATERAL (
        SELECT r.fecha, r.horas_riego FROM registro_riego r
        WHERE r.bloque_id = b.id AND r.es_riego_largo AND r.fecha <= ${hoy}::date
        ORDER BY r.fecha DESC LIMIT 1) u
      WHERE b.campo_id = ${uuid}::uuid`;
    for (const f of filas) out[f.codigo] = { ultimo: iso(f.fecha), horas: f.horas };
    return out;
  }

  async ultimoRiegoPrevio(campoId: string, antesDe: string): Promise<Record<string, string | null>> {
    const uuid = await this.uuid(campoId);
    const out: Record<string, string | null> = {};
    for (const b of await this.bloques(campoId)) out[b.codigo] = null;
    if (!uuid) return out;
    const filas = await this.prisma.$queryRaw<{ codigo: string; fecha: Date }[]>`
      SELECT b.codigo, u.fecha
      FROM bloques b CROSS JOIN LATERAL (
        SELECT r.fecha FROM registro_riego r
        WHERE r.bloque_id = b.id AND r.fecha < ${new Date(antesDe)} AND r.horas_riego > 0
        ORDER BY r.fecha DESC LIMIT 1) u
      WHERE b.campo_id = ${uuid}::uuid`;
    for (const f of filas) out[f.codigo] = iso(f.fecha);
    return out;
  }

  async caudalimetro(campoId: string, anio?: number): Promise<CaudalimetroMes[]> {
    const uuid = await this.uuid(campoId);
    if (!uuid) return [];
    const filas = await this.prisma.caudalimetroMensual.findMany({
      where: { bloque: { campoId: uuid }, ...(anio ? { anio } : {}), m3Reales: { not: null } },
      select: { anio: true, mes: true, m3Reales: true, bloque: { select: { codigo: true, superficieHa: true } } },
      orderBy: [{ anio: "asc" }, { mes: "asc" }],
    });
    // Mismo orden que la planilla: bloque (sector, orientación, código) y luego fecha.
    const pos = new Map((await this.bloques(campoId)).map((b, i) => [b.codigo, i]));
    return filas
      .map((f) => {
        const m3 = Number(f.m3Reales);
        const ha = num(f.bloque.superficieHa);
        return { bloqueId: f.bloque.codigo, anio: f.anio, mes: f.mes, m3, mm: ha ? Math.round((m3 / (ha * 10)) * 10) / 10 : null };
      })
      .sort((a, b) => (pos.get(a.bloqueId) ?? 0) - (pos.get(b.bloqueId) ?? 0) || a.anio - b.anio || a.mes - b.mes);
  }
}
