import { BadRequestException, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { createHash } from "node:crypto";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { SimuladorRiegoService } from "../riego/simulador-riego.service";
import { TOPE_FILAS_ICC, type CargaIcc, type ControlHeladas, type ResultadoCargaIcc, type RiegoIccDia } from "../contracts";
import { diasEntre, hoyLocal, sumarDias } from "../lib/fecha";
import { redondear } from "./agregador.logic";
import { ErrorDeLectura, leerInformeXls, type InformeLeido } from "./lector-xls";
import type { FilaInforme, ResultadoInforme } from "./modelo";
import { horasRegadas, procesarInforme } from "./motor";
import { horasReales, horasReloj, jornadaDe } from "./pareador.logic";
import { HORA_CORTE_JORNADA } from "./motor";
import {
  HORAS_RIEGO_LARGO,
  claveDia,
  planificarRegistro,
  type RegistroDeseado,
  type RegistroPrevio,
} from "./registro.logic";

/** Lo que entrega multer: el archivo entero en memoria (nunca toca el disco). */
export interface ArchivoSubido {
  originalname: string;
  size: number;
  buffer: Buffer;
}

type Tx = Prisma.TransactionClient;

/** La carga inserta miles de filas y recalcula el riego del campo: más que los 5 s por defecto de Prisma. */
const TRANSACCION = { maxWait: 15_000, timeout: 180_000 };
const LOTE = 2_000;
/** Tope de días por consulta del detalle diario. */
const MAX_DIAS_DETALLE = 93;

// Hora de reloj del fundo <-> columna TIMESTAMP sin zona. Prisma la entrega
// como Date en UTC: se lee y se escribe "como si fuera UTC", sin convertir.
const aFecha = (ts: string | null): Date | null => (ts ? new Date(`${ts}Z`) : null);
const aTexto = (d: Date | null): string | null => (d ? d.toISOString().slice(0, 19) : null);
const aDia = (iso: string): Date => new Date(`${iso}T00:00:00Z`);
const deDia = (d: Date): string => d.toISOString().slice(0, 10);
const num = (d: Prisma.Decimal | null): number | null => (d == null ? null : Number(d));

function enLotes<T>(xs: T[], n = LOTE): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

/** Igual que la app de escritorio: mismo instante + mismo texto = mismo evento. */
const hashEvento = (f: FilaInforme) => createHash("sha256").update(`${f.ts ?? ""}|${f.evento.trim()}`).digest("hex");

/**
 * Carga del informe `.xls` del ICC.
 *
 * Se guardan los eventos crudos y el archivo original; los ciclos, el detalle
 * por día y las horas de `registro_riego` se recalculan en cada carga a partir
 * de TODOS los eventos del campo. Así un riego partido entre dos informes se
 * arma solo, subir dos veces el mismo período no duplica nada, y deshacer una
 * carga deja todo como estaba.
 */
@Injectable()
export class InformeIccService {
  private readonly log = new Logger(InformeIccService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly simulador: SimuladorRiegoService,
  ) {}

  private async campoUuid(campoId: string): Promise<string> {
    const campo = await this.prisma.campo.findUnique({ where: { codigo: campoId }, select: { id: true } });
    if (!campo) throw new NotFoundException(`Campo ${campoId} no existe`);
    return campo.id;
  }

  async cargar(campoId: string, archivo: ArchivoSubido | undefined, usuarioId: string | null): Promise<ResultadoCargaIcc> {
    if (!archivo?.buffer?.length) throw new BadRequestException("Falta el archivo del informe.");
    let informe: InformeLeido;
    try {
      informe = leerInformeXls(archivo.buffer);
    } catch (err) {
      if (err instanceof ErrorDeLectura) throw new BadRequestException(err.message);
      throw err;
    }
    const campo = await this.campoUuid(campoId);
    const marcas = informe.filas.map((f) => f.ts).filter((t): t is string => t != null).sort();
    const desde = marcas[0] ?? null;
    const hasta = marcas[marcas.length - 1] ?? null;

    const previa = await this.prisma.iccCarga.findUnique({
      where: { campoId_sha256: { campoId: campo, sha256: informe.sha256 } },
      select: SELECT_CARGA,
    });
    if (previa) {
      return { ...aCarga(previa), yaCargado: true, ...resumen(procesarInforme(informe.filas), desde, hasta) };
    }

    const { carga, yaCargado } = await this.prisma.$transaction(async (tx) => {
      await this.serializar(tx, campo);
      // Se vuelve a mirar YA con el candado: dos copias del mismo archivo subidas a la
      // vez pasan la comprobación de arriba, y la segunda no debe chocar con la primera.
      const repetida = await tx.iccCarga.findUnique({
        where: { campoId_sha256: { campoId: campo, sha256: informe.sha256 } },
        select: SELECT_CARGA,
      });
      if (repetida) return { carga: repetida, yaCargado: true };
      const creada = await tx.iccCarga.create({
        data: {
          campoId: campo,
          nombreArchivo: nombreDeArchivo(archivo.originalname),
          sha256: informe.sha256,
          tamanoBytes: archivo.size,
          archivo: archivo.buffer,
          filas: informe.filas.length,
          eventosNuevos: 0,
          eventosRepetidos: 0,
          primerEvento: aFecha(desde),
          ultimoEvento: aFecha(hasta),
          usuarioId,
        },
        select: { id: true },
      });
      const nuevos = await this.insertarEventos(tx, campo, creada.id, informe.filas);
      await this.recalcular(tx, campo);
      const actualizada = await tx.iccCarga.update({
        where: { id: creada.id },
        data: { eventosNuevos: nuevos, eventosRepetidos: informe.filas.length - nuevos },
        select: SELECT_CARGA,
      });
      return { carga: actualizada, yaCargado: false };
    }, TRANSACCION);

    if (!yaCargado) this.simulador.invalidar(campoId);
    if (!yaCargado) {
      this.log.log(`${campoId}: informe ${archivo.originalname} — ${carga.eventosNuevos} eventos nuevos de ${carga.filas}`);
    }
    // El resumen habla de lo que trae ESTE archivo, calculado solo: lo que aporta al historial ya quedó guardado.
    return { ...aCarga(carga), yaCargado, ...resumen(procesarInforme(informe.filas), desde, hasta) };
  }

  async listar(campoId: string): Promise<CargaIcc[]> {
    const campo = await this.campoUuid(campoId);
    const filas = await this.prisma.iccCarga.findMany({
      where: { campoId: campo },
      orderBy: { creadoEn: "desc" },
      select: SELECT_CARGA,
    });
    return filas.map(aCarga);
  }

  /** Deshace una carga: saca sus eventos y deja el riego como si nunca se hubiera subido. */
  async deshacer(campoId: string, cargaId: string): Promise<CargaIcc[]> {
    const campo = await this.campoUuid(campoId);
    const carga = await this.prisma.iccCarga.findFirst({
      where: { id: cargaId, campoId: campo },
      select: { id: true, primerEvento: true, ultimoEvento: true },
    });
    if (!carga) throw new NotFoundException("Ese informe no existe.");

    await this.prisma.$transaction(async (tx) => {
      await this.serializar(tx, campo);
      await tx.iccCarga.delete({ where: { id: carga.id } }); // sus eventos se van en cascada
      // Un evento pertenece a la primera carga que lo trajo. Si otro informe
      // cubría parte del mismo período, sus eventos se fueron con esta: se
      // vuelven a sacar de su archivo original.
      const solapadas =
        carga.primerEvento && carga.ultimoEvento
          ? await tx.iccCarga.findMany({
              where: { campoId: campo, primerEvento: { lte: carga.ultimoEvento }, ultimoEvento: { gte: carga.primerEvento } },
              orderBy: { creadoEn: "asc" },
              select: { id: true, archivo: true },
            })
          : [];
      for (const otra of solapadas) {
        await this.insertarEventos(tx, campo, otra.id, leerInformeXls(Buffer.from(otra.archivo)).filas);
      }
      await this.recalcular(tx, campo);
    }, TRANSACCION);
    this.simulador.invalidar(campoId);
    return this.listar(campoId);
  }

  /** Detalle del riego por bloque y día. Sin fechas, los últimos 7 días. */
  async dias(campoId: string, desde?: string, hasta?: string): Promise<RiegoIccDia[]> {
    const campo = await this.campoUuid(campoId);
    const h = hasta ?? (desde ? sumarDias(desde, 6) : hoyLocal());
    const d = desde ?? sumarDias(h, -6);
    if (diasEntre(d, h) > MAX_DIAS_DETALLE) {
      throw new BadRequestException(`El detalle admite hasta ${MAX_DIAS_DETALLE} días por consulta.`);
    }
    const filas = await this.prisma.iccRiegoDia.findMany({
      where: { bloque: { campoId: campo }, fecha: { gte: aDia(d), lte: aDia(h) } },
      include: { bloque: { select: { codigo: true, caudalLtsSeg: true } } },
      orderBy: [{ fecha: "asc" }, { bloque: { codigo: "asc" } }],
    });
    return filas.map((f) => {
      const caudal = num(f.caudalM3h);
      const ls = num(f.bloque.caudalLtsSeg);
      const caudalBloque = ls && ls > 0 ? redondear(ls * 3.6, 2) : null;
      const medidas = { horasReloj: num(f.horasReloj), horasContador: num(f.horasContador) };
      return {
        bloqueId: f.bloque.codigo,
        fecha: deDia(f.fecha),
        nCiclos: f.nCiclos,
        horasRegadas: horasRegadas(medidas),
        ...medidas,
        horasProgramadasIcc: num(f.horasProgramadasIcc),
        pendienteMin: f.pendienteSeg == null ? null : Math.round(f.pendienteSeg / 60),
        cortes: f.cortes,
        sinCierre: f.sinCierre,
        caudalM3h: caudal,
        flujoEsperadoM3h: num(f.flujoEsperadoM3h),
        desvCaudalPct: num(f.desvCaudalPct),
        caudalBloqueM3h: caudalBloque,
        // Un caudal medido en 0 es "sin medición" (programas sin caudalímetro), no una caída del 100 %.
        desvCaudalBloquePct:
          caudal && caudalBloque ? redondear(((caudal - caudalBloque) * 100) / caudalBloque, 1) : null,
        inicio: aTexto(f.inicio),
        fin: aTexto(f.fin),
        observaciones: f.observaciones,
      };
    });
  }

  /**
   * Control de heladas: las activaciones del rango. Salen de los ciclos del ICC de tipo
   * `helada` (programas con "HELADA" o "CH" en el nombre), que arrancan solos. Sin fechas,
   * los últimos 7 días.
   */
  async heladas(campoId: string, desde?: string, hasta?: string): Promise<ControlHeladas> {
    const campo = await this.campoUuid(campoId);
    const h = hasta ?? (desde ? sumarDias(desde, 6) : hoyLocal());
    const d = desde ?? sumarDias(h, -6);
    if (diasEntre(d, h) > MAX_DIAS_DETALLE) {
      throw new BadRequestException(`Las heladas admiten hasta ${MAX_DIAS_DETALLE} días por consulta.`);
    }
    const filas = await this.prisma.iccCiclo.findMany({
      where: { campoId: campo, tipo: "helada", jornada: { gte: aDia(d), lte: aDia(h) } },
      orderBy: [{ inicio: "asc" }, { id: "asc" }],
      select: { programa: true, jornada: true, inicio: true, fin: true, horasReloj: true, cierre: true, caudalM3h: true, flujoEsperadoM3h: true },
    });
    return {
      desde: d,
      hasta: h,
      activaciones: filas.map((f) => ({
        programa: f.programa,
        jornada: f.jornada ? deDia(f.jornada) : null,
        inicio: aTexto(f.inicio),
        fin: aTexto(f.fin),
        horas: num(f.horasReloj),
        cierre: f.cierre as "cerrado" | "sin_cierre" | "sin_inicio",
        caudalM3h: num(f.caudalM3h),
        flujoEsperadoM3h: num(f.flujoEsperadoM3h),
      })),
    };
  }

  // ------------------------------------------------------------------ interno

  /**
   * Una sola carga o deshacer a la vez por campo: cada una recalcula TODO el riego
   * del campo, y dos al mismo tiempo se pisarían (ciclos duplicados o un cálculo a
   * medias). El candado se suelta solo al terminar la transacción.
   */
  private async serializar(tx: Tx, campo: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('icc_carga'), hashtext(${campo}))`;
  }

  /** Inserta los eventos que el campo todavía no tiene. Devuelve cuántos eran nuevos. */
  private async insertarEventos(tx: Tx, campo: string, cargaId: string, filas: FilaInforme[]): Promise<number> {
    let nuevos = 0;
    for (const lote of enLotes(filas)) {
      const r = await tx.iccEvento.createMany({
        data: lote.map((f) => ({
          campoId: campo,
          cargaId,
          ts: aFecha(f.ts),
          texto: f.evento,
          falla: f.falla.slice(0, 60),
          fila: f.fila,
          hash: hashEvento(f),
        })),
        skipDuplicates: true,
      });
      nuevos += r.count;
    }
    return nuevos;
  }

  /**
   * Rehace todo lo derivado del campo a partir de sus eventos: ciclos, detalle
   * por día y las horas de `registro_riego` (el trigger mantiene el resumen mensual).
   */
  private async recalcular(tx: Tx, campo: string): Promise<void> {
    const [eventos, bloques] = await Promise.all([
      tx.iccEvento.findMany({
        where: { campoId: campo },
        orderBy: [{ ts: "asc" }, { fila: "asc" }, { id: "asc" }],
        select: { ts: true, texto: true, falla: true, fila: true },
      }),
      tx.bloque.findMany({ where: { campoId: campo }, select: { id: true, codigo: true } }),
    ]);
    const idDe = new Map(bloques.map((b) => [b.codigo, b.id]));
    const codigoDe = new Map(bloques.map((b) => [b.id, b.codigo]));
    const res = procesarInforme(eventos.map((e) => ({ fila: e.fila, ts: aTexto(e.ts), evento: e.texto, falla: e.falla })));

    // ---- ciclos (todos los programas) ----
    await tx.iccCiclo.deleteMany({ where: { campoId: campo } });
    for (const lote of enLotes(res.ciclos)) {
      await tx.iccCiclo.createMany({
        data: lote.map((c) => {
          const contador = horasReales(c);
          const reloj = horasReloj(c);
          return {
            campoId: campo,
            tipo: c.tipo,
            programa: c.programa.slice(0, 160),
            bloqueId: c.bloque ? (idDe.get(c.bloque) ?? null) : null,
            jornada: c.jornada ? aDia(c.jornada) : null,
            inicio: aFecha(c.inicio),
            fin: aFecha(c.fin),
            filaInicio: c.filaInicio,
            filaFin: c.filaFin,
            restanteInicioSeg: c.restanteInicioSeg,
            restanteFinSeg: c.restanteFinSeg,
            cierre: c.cierre,
            reanuncios: c.reanuncios,
            caudalM3h: c.caudalM3h,
            flujoEsperadoM3h: c.flujoEsperadoM3h,
            horasContador: contador == null ? null : redondear(contador, 3),
            horasReloj: reloj == null ? null : redondear(reloj, 3),
            observaciones: c.observaciones.join("; ") || null,
          };
        }),
      });
    }

    // ---- detalle por día y registro de riego (solo bloques del campo) ----
    const dias = res.riegos.filter((r) => r.tipo === "bloque" && idDe.has(r.clave));
    const deseados: RegistroDeseado[] = [];
    for (const r of dias) {
      const horas = horasRegadas(r);
      if (horas == null || horas <= 0) continue; // sin cierre: hay detalle, pero no horas que registrar
      const h = redondear(horas, 2);
      deseados.push({ bloque: r.clave, fecha: r.jornada, horas: h, esRiegoLargo: h >= HORAS_RIEGO_LARGO });
    }

    const diasViejos = await tx.iccRiegoDia.findMany({
      where: { bloque: { campoId: campo }, horasPrevias: { not: null } },
      select: { bloqueId: true, fecha: true, horasPrevias: true, fuentePrevia: true, largoPrevio: true },
    });
    const previosGuardados = new Map<string, RegistroPrevio>();
    for (const v of diasViejos) {
      const bloque = codigoDe.get(v.bloqueId);
      if (!bloque || v.horasPrevias == null || v.fuentePrevia == null) continue;
      previosGuardados.set(claveDia({ bloque, fecha: deDia(v.fecha) }), {
        horas: Number(v.horasPrevias),
        fuente: v.fuentePrevia,
        esRiegoLargo: v.largoPrevio ?? false,
      });
    }

    const fechas = deseados.map((d) => d.fecha).sort();
    const existentes = await tx.registroRiego.findMany({
      where: {
        bloque: { campoId: campo },
        OR: [
          { fuente: "icc_pro" },
          ...(fechas.length ? [{ fecha: { gte: aDia(fechas[0]), lte: aDia(fechas[fechas.length - 1]) } }] : []),
        ],
      },
      select: { bloqueId: true, fecha: true, horasRiego: true, fuente: true, esRiegoLargo: true },
    });
    const plan = planificarRegistro(
      deseados,
      existentes.map((e) => ({
        bloque: codigoDe.get(e.bloqueId) as string,
        fecha: deDia(e.fecha),
        horas: Number(e.horasRiego),
        fuente: e.fuente,
        esRiegoLargo: e.esRiegoLargo,
      })),
      previosGuardados,
    );

    await tx.iccRiegoDia.deleteMany({ where: { bloque: { campoId: campo } } });
    for (const lote of enLotes(dias)) {
      await tx.iccRiegoDia.createMany({
        data: lote.map((r) => {
          const previo = plan.previos.get(claveDia({ bloque: r.clave, fecha: r.jornada }));
          return {
            bloqueId: idDe.get(r.clave) as string,
            fecha: aDia(r.jornada),
            nCiclos: r.nCiclos,
            horasContador: r.horasContador == null ? null : redondear(r.horasContador, 2),
            horasReloj: r.horasReloj == null ? null : redondear(r.horasReloj, 2),
            horasProgramadasIcc: r.horasProgramadasIcc == null ? null : redondear(r.horasProgramadasIcc, 2),
            pendienteSeg: r.pendienteSeg,
            cortes: r.cortes,
            sinCierre: r.sinCierre,
            caudalM3h: r.caudalM3h,
            flujoEsperadoM3h: r.flujoEsperadoM3h,
            desvCaudalPct: r.desvCaudalPct,
            inicio: aFecha(r.inicio),
            fin: aFecha(r.fin),
            observaciones: r.observaciones.join("; ") || null,
            horasPrevias: previo?.horas ?? null,
            fuentePrevia: previo?.fuente ?? null,
            largoPrevio: previo?.esRiegoLargo ?? null,
          };
        }),
      });
    }

    const donde = (c: { bloque: string; fecha: string }) => ({
      bloqueId_fecha: { bloqueId: idDe.get(c.bloque) as string, fecha: aDia(c.fecha) },
    });
    for (const lote of enLotes(plan.crear)) {
      await tx.registroRiego.createMany({
        data: lote.map((d) => ({
          bloqueId: idDe.get(d.bloque) as string,
          fecha: aDia(d.fecha),
          horasRiego: d.horas,
          esRiegoLargo: d.esRiegoLargo,
          fuente: "icc_pro" as const,
        })),
      });
    }
    for (const d of plan.actualizar) {
      await tx.registroRiego.update({
        where: donde(d),
        data: { horasRiego: d.horas, esRiegoLargo: d.esRiegoLargo, fuente: "icc_pro" },
      });
    }
    for (const r of plan.restaurar) {
      await tx.registroRiego.update({
        where: donde(r),
        data: { horasRiego: r.horas, esRiegoLargo: r.esRiegoLargo, fuente: r.fuente },
      });
    }
    for (const b of plan.borrar) await tx.registroRiego.delete({ where: donde(b) });
  }
}

const SELECT_CARGA = {
  id: true,
  nombreArchivo: true,
  creadoEn: true,
  filas: true,
  eventosNuevos: true,
  eventosRepetidos: true,
  primerEvento: true,
  ultimoEvento: true,
  usuario: { select: { nombre: true } },
} satisfies Prisma.IccCargaSelect;

function aCarga(c: Prisma.IccCargaGetPayload<{ select: typeof SELECT_CARGA }>): CargaIcc {
  return {
    id: c.id,
    nombreArchivo: c.nombreArchivo,
    cargadoEn: c.creadoEn.toISOString(),
    cargadoPor: c.usuario?.nombre ?? null,
    filas: c.filas,
    eventosNuevos: c.eventosNuevos,
    eventosRepetidos: c.eventosRepetidos,
    desde: aTexto(c.primerEvento),
    hasta: aTexto(c.ultimoEvento),
    topeAlcanzado: c.filas >= TOPE_FILAS_ICC,
  };
}

/** Lo que el archivo significó para el riego, contado sobre las jornadas que cubre. */
function resumen(
  res: ResultadoInforme,
  desde: string | null,
  hasta: string | null,
): Pick<ResultadoCargaIcc, "diasConRiego" | "bloquesConRiego" | "horasRegadas" | "noClasificados" | "fallas" | "riegosSinCierre"> {
  const j0 = jornadaDe(desde, HORA_CORTE_JORNADA);
  const j1 = jornadaDe(hasta, HORA_CORTE_JORNADA);
  const bloques = res.riegos.filter((r) => r.tipo === "bloque" && (!j0 || r.jornada >= j0) && (!j1 || r.jornada <= j1));
  return {
    diasConRiego: new Set(bloques.map((r) => r.jornada)).size,
    bloquesConRiego: new Set(bloques.map((r) => r.clave)).size,
    horasRegadas: redondear(bloques.reduce((a, r) => a + (horasRegadas(r) ?? 0), 0), 1),
    noClasificados: res.noClasificados.length,
    fallas: res.fallas.length,
    riegosSinCierre: bloques.filter((r) => r.sinCierre).length,
  };
}

/**
 * Multer entrega el nombre del archivo leído como latin1: «ñandú» llega como «Ã±andÃº». Se recupera el UTF-8 original
 * (solo si el resultado es válido) y se acota al largo de la columna (255).
 */
export function nombreDeArchivo(original: string): string {
  const utf8 = Buffer.from(original, "latin1").toString("utf8");
  const nombre = utf8.includes("�") ? original : utf8;
  return nombre.slice(0, 255);
}
