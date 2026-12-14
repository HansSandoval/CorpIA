import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { createHash } from "node:crypto";
import * as XLSX from "xlsx";
import { PrismaService } from "../prisma/prisma.service";
import type {
  FertAjustesInput,
  FertAplicacion,
  FertAplicacionInput,
  FertAplicador,
  FertProducto,
  FertProgramaInput,
  FertSector,
  Fertilizacion,
  ResultadoImportacionFert,
} from "../contracts";
import { nombreDeArchivo } from "../informe-icc/informe-icc.service";
import { tamanoDescomprimidoZip } from "../informe-icc/lector-xls";
import { ErrorLibro, leerLibroFertilizacion, PRODUCTOS_BASE, rangoTemporada } from "./libro.logic";
import { esUuid, mesDe, riegoIccDe, temporadaDe } from "./fertilizacion.logic";

/** Lo que entrega multer: el archivo entero en memoria (nunca toca el disco). */
export interface ArchivoSubido {
  originalname: string;
  size: number;
  buffer: Buffer;
}

type Tx = Prisma.TransactionClient;

const MAGIC_ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const MAX_DESCOMPRIMIDO = 64 * 1024 * 1024;
const TRANSACCION = { maxWait: 15_000, timeout: 120_000 };
/** Para que «no calza» marque el ICC: menos de esto en un día no cuenta como riego. */
const HORAS_MIN_RIEGO = 0.1;

const aDia = (iso: string) => new Date(`${iso}T00:00:00Z`);
const deDia = (d: Date) => d.toISOString().slice(0, 10);
const aMes = (mes: string) => new Date(`${mes}-01T00:00:00Z`);
const num = (d: Prisma.Decimal | null): number | null => (d == null ? null : Number(d));

/**
 * Fertilización (fertirriego) de un campo: productos, aplicadores, programa de la asesoría,
 * cuentas por bloque y aplicaciones. Cada escritura devuelve la fertilización completa, que es
 * lo que la pantalla necesita para recalcular la orden del día (`frontend/src/lib/fertilizacion.ts`).
 *
 * Los ids de bloque que viajan son los códigos (6001P), como en el resto de la API.
 */
@Injectable()
export class FertilizacionService {
  constructor(private readonly prisma: PrismaService) {}

  private async campoUuid(campoId: string): Promise<string> {
    const campo = await this.prisma.campo.findUnique({ where: { codigo: campoId }, select: { id: true } });
    if (!campo) throw new NotFoundException(`Campo ${campoId} no existe`);
    return campo.id;
  }

  private async bloquesDe(campo: string, db: Tx | PrismaService = this.prisma) {
    const filas = await db.bloque.findMany({ where: { campoId: campo }, select: { id: true, codigo: true } });
    return { porCodigo: new Map(filas.map((b) => [b.codigo, b.id])), porId: new Map(filas.map((b) => [b.id, b.codigo])) };
  }

  /** Una escritura a la vez por campo: dos «agregar todo» simultáneos no se pisan. */
  private async serializar(tx: Tx, campo: string): Promise<void> {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('fertilizacion'), hashtext(${campo}))`;
  }

  async datos(campoId: string): Promise<Fertilizacion> {
    const campo = await this.campoUuid(campoId);
    const [productos, aplicadores, programa, fertBloques, aplicaciones, bloques] = await Promise.all([
      this.prisma.fertProducto.findMany({ where: { campoId: campo }, orderBy: [{ orden: "asc" }, { creadoEn: "asc" }] }),
      this.prisma.fertAplicador.findMany({ where: { campoId: campo }, orderBy: { creadoEn: "asc" } }),
      this.prisma.fertPrograma.findMany({ where: { campoId: campo } }),
      this.prisma.fertBloque.findMany({ where: { bloque: { campoId: campo } } }),
      this.prisma.fertAplicacion.findMany({ where: { campoId: campo }, orderBy: [{ fecha: "asc" }, { creadoEn: "asc" }] }),
      this.prisma.bloque.findMany({
        where: { campoId: campo },
        select: { id: true, codigo: true, superficieHa: true, precipitacionSistemaMmh: true, horasNormales: true },
      }),
    ]);
    const codigo = new Map(bloques.map((b) => [b.id, b.codigo]));

    // Riego registrado por el ICC (lo que valida que la fertilización fue por riego).
    const rango = await this.prisma.iccRiegoDia.aggregate({ where: { bloque: { campoId: campo } }, _min: { fecha: true }, _max: { fecha: true } });
    const cobertura = rango._min.fecha && rango._max.fecha ? { desde: deDia(rango._min.fecha), hasta: deDia(rango._max.fecha) } : null;
    const regados = new Set<string>();
    if (cobertura) {
      const dias = await this.prisma.iccRiegoDia.findMany({
        where: { bloque: { campoId: campo } },
        select: { bloqueId: true, fecha: true, horasReloj: true, horasContador: true },
      });
      for (const d of dias) {
        if ((num(d.horasReloj) ?? num(d.horasContador) ?? 0) >= HORAS_MIN_RIEGO) regados.add(`${codigo.get(d.bloqueId)}|${deDia(d.fecha)}`);
      }
    }

    const programaOut: Fertilizacion["programa"] = { adulto: {}, clonal: {} };
    for (const p of programa) {
      const sector = p.sector as FertSector;
      if (sector !== "adulto" && sector !== "clonal") continue;
      (programaOut[sector][deDia(p.mes).slice(0, 7)] ??= {})[p.productoId] = Number(p.dosis);
    }

    const libro: Fertilizacion["libro"] = {};
    const cuentasHoja: Fertilizacion["cuentasHoja"] = {};
    const porBloque = new Map(fertBloques.map((f) => [f.bloqueId, f]));
    for (const b of bloques) {
      const f = porBloque.get(b.id);
      const mmApp = num(b.precipitacionSistemaMmh) != null && num(b.horasNormales) != null ? num(b.precipitacionSistemaMmh)! * num(b.horasNormales)! : null;
      if (!f) continue;
      libro[b.codigo] = { cuenta: f.cuenta, ha: num(f.haLibro) ?? num(b.superficieHa) ?? 0, mm: num(f.mmLibro) ?? mmApp ?? 0 };
      if (f.cuentaHoja != null) cuentasHoja[b.codigo] = f.cuentaHoja;
    }

    const mesesConDatos = [...programa.map((p) => deDia(p.mes).slice(0, 7)), ...aplicaciones.map((a) => deDia(a.mes).slice(0, 7))].sort();
    const temporada = temporadaDe(mesesConDatos.length ? mesesConDatos[mesesConDatos.length - 1] : new Date().toISOString().slice(0, 7));

    return {
      temporada: temporada.etiqueta,
      meses: temporada.meses,
      productos: productos.map(
        (p): FertProducto => ({
          id: p.id,
          nombre: p.nombre,
          unidad: p.unidad as FertProducto["unidad"],
          unidadPrograma: p.unidadPrograma as FertProducto["unidadPrograma"],
          densidad: num(p.densidad),
          sacoKg: num(p.sacoKg),
          paso: Number(p.paso),
          topeKgHaMm: num(p.topeKgHaMm),
          riegos: p.riegos,
          estanqueAparte: p.estanqueAparte,
          precio: num(p.precio),
          activo: p.activo,
        }),
      ),
      aplicadores: aplicadores.map((a): FertAplicador => ({ id: a.id, nombre: a.nombre, activo: a.activo })),
      programa: programaOut,
      libro,
      cuentasHoja,
      icc: cobertura ?? { desde: "", hasta: "" },
      aplicaciones: aplicaciones.flatMap((a): FertAplicacion[] => {
        const bloque = codigo.get(a.bloqueId);
        if (!bloque) return [];
        const fecha = a.fecha ? deDia(a.fecha) : null;
        return [
          {
            id: a.id,
            bloqueId: bloque,
            productoId: a.productoId,
            mes: deDia(a.mes).slice(0, 7),
            fecha,
            dosis: num(a.dosis),
            real: num(a.cantidadReal),
            aplicadorId: a.aplicadorId,
            origen: a.origen === "libro" ? "libro" : "app",
            riegoIcc: riegoIccDe(bloque, fecha, regados, cobertura),
            ...(a.textoLibro ? { textoLibro: a.textoLibro } : {}),
          },
        ];
      }),
    };
  }

  /** Pone productos en el riego de sus bloques (o cambia dosis, real o aplicador). Una por bloque, producto y día. */
  async guardarAplicaciones(campoId: string, entradas: FertAplicacionInput[], usuarioId: string | null): Promise<Fertilizacion> {
    const campo = await this.campoUuid(campoId);
    await this.prisma.$transaction(async (tx) => {
      await this.serializar(tx, campo);
      const { porCodigo } = await this.bloquesDe(campo, tx);
      const productos = new Set((await tx.fertProducto.findMany({ where: { campoId: campo }, select: { id: true } })).map((p) => p.id));
      const aplicadores = new Set((await tx.fertAplicador.findMany({ where: { campoId: campo }, select: { id: true } })).map((a) => a.id));
      for (const e of entradas) {
        const bloqueId = porCodigo.get(e.bloqueId);
        if (!bloqueId) throw new BadRequestException(`El bloque ${e.bloqueId} no es de este campo.`);
        if (!productos.has(e.productoId)) throw new BadRequestException("Producto desconocido en este campo.");
        if (e.aplicadorId && !aplicadores.has(e.aplicadorId)) throw new BadRequestException("Aplicador desconocido en este campo.");
        const data = {
          dosis: e.dosis,
          cantidadReal: e.real,
          aplicadorId: e.real == null ? null : (e.aplicadorId ?? null),
          usuarioId,
          actualizadoEn: new Date(),
        };
        const previa = await tx.fertAplicacion.findFirst({
          where: { campoId: campo, bloqueId, productoId: e.productoId, fecha: aDia(e.fecha), origen: "app" },
          select: { id: true },
        });
        if (previa) await tx.fertAplicacion.update({ where: { id: previa.id }, data });
        else {
          await tx.fertAplicacion.create({
            data: { ...data, campoId: campo, bloqueId, productoId: e.productoId, fecha: aDia(e.fecha), mes: aMes(mesDe(e.fecha)), origen: "app" },
          });
        }
      }
    }, TRANSACCION);
    return this.datos(campoId);
  }

  /** Quita de la orden una aplicación hecha en la app (lo importado del libro no se borra desde aquí). */
  async quitarAplicacion(campoId: string, id: string): Promise<Fertilizacion> {
    const campo = await this.campoUuid(campoId);
    const r = await this.prisma.fertAplicacion.deleteMany({ where: { id, campoId: campo, origen: "app" } });
    if (r.count === 0) throw new NotFoundException("Esa aplicación no existe o viene del libro.");
    return this.datos(campoId);
  }

  async guardarPrograma(campoId: string, e: FertProgramaInput): Promise<Fertilizacion> {
    const campo = await this.campoUuid(campoId);
    const producto = await this.prisma.fertProducto.findFirst({ where: { id: e.productoId, campoId: campo }, select: { id: true } });
    if (!producto) throw new BadRequestException("Producto desconocido en este campo.");
    const clave = { campoId_sector_mes_productoId: { campoId: campo, sector: e.sector, mes: aMes(e.mes), productoId: e.productoId } };
    if (e.dosis == null || e.dosis <= 0) await this.prisma.fertPrograma.deleteMany({ where: clave.campoId_sector_mes_productoId });
    else {
      await this.prisma.fertPrograma.upsert({
        where: clave,
        create: { ...clave.campoId_sector_mes_productoId, dosis: e.dosis },
        update: { dosis: e.dosis },
      });
    }
    return this.datos(campoId);
  }

  /**
   * Aplicadores, productos o cuentas. Las listas llegan completas: lo que trae un id de la base
   * se actualiza, lo que trae un id provisorio (recién agregado en la pantalla) se crea. Nada se
   * borra: «eliminar» es `activo = false`, así lo ya registrado conserva su nombre.
   */
  async guardarAjustes(campoId: string, e: FertAjustesInput): Promise<Fertilizacion> {
    const campo = await this.campoUuid(campoId);
    await this.prisma.$transaction(async (tx) => {
      await this.serializar(tx, campo);
      if ("aplicadores" in e) {
        const existentes = new Set((await tx.fertAplicador.findMany({ where: { campoId: campo }, select: { id: true } })).map((a) => a.id));
        for (const a of e.aplicadores) {
          const data = { nombre: a.nombre.trim(), activo: a.activo };
          if (esUuid(a.id) && existentes.has(a.id)) await tx.fertAplicador.update({ where: { id: a.id }, data });
          else await tx.fertAplicador.create({ data: { ...data, campoId: campo } });
        }
      } else if ("productos" in e) {
        const existentes = new Set((await tx.fertProducto.findMany({ where: { campoId: campo }, select: { id: true } })).map((p) => p.id));
        let orden = existentes.size;
        for (const p of e.productos) {
          const data = {
            nombre: p.nombre.trim(),
            unidad: p.unidad,
            unidadPrograma: p.unidadPrograma,
            densidad: p.densidad,
            sacoKg: p.unidad === "kg" ? p.sacoKg : null,
            paso: p.paso,
            topeKgHaMm: p.topeKgHaMm,
            riegos: p.riegos,
            estanqueAparte: p.estanqueAparte,
            precio: p.precio,
            activo: p.activo,
          };
          if (esUuid(p.id) && existentes.has(p.id)) await tx.fertProducto.update({ where: { id: p.id }, data });
          else await tx.fertProducto.create({ data: { ...data, campoId: campo, orden: orden++ } });
        }
      } else {
        const { porCodigo } = await this.bloquesDe(campo, tx);
        for (const [codigo, cuenta] of Object.entries(e.cuentas)) {
          const bloqueId = porCodigo.get(codigo);
          if (!bloqueId) throw new BadRequestException(`El bloque ${codigo} no es de este campo.`);
          await tx.fertBloque.upsert({ where: { bloqueId }, create: { bloqueId, cuenta }, update: { cuenta } });
        }
      }
    }, TRANSACCION);
    return this.datos(campoId);
  }

  /**
   * Importa el libro de fertilización. Se puede repetir: los productos se reconocen por su
   * clave, los aplicadores por su nombre, las aplicaciones del libro se reemplazan (solo las de SU
   * temporada: las de años anteriores quedan) y lo registrado en la app no se toca. El archivo
   * original se guarda en `fert_carga`. Una cuenta ya corregida a mano no se pisa.
   */
  async importarLibro(campoId: string, archivo: ArchivoSubido | undefined, usuarioId: string | null = null): Promise<ResultadoImportacionFert> {
    if (!archivo?.buffer?.length) throw new BadRequestException("Falta el archivo del libro.");
    const contenido = archivo.buffer;
    if (contenido.length < 4 || !contenido.subarray(0, 4).equals(MAGIC_ZIP)) {
      throw new BadRequestException("El archivo no es un Excel (.xlsx). Sube el libro «Programa fertilización» tal cual.");
    }
    const zip = tamanoDescomprimidoZip(contenido);
    if (!zip || zip.bytes > MAX_DESCOMPRIMIDO) throw new BadRequestException("El archivo no se puede leer o su contenido es demasiado grande.");
    let libro;
    try {
      libro = leerLibroFertilizacion(XLSX.read(contenido, { type: "buffer", cellFormula: false, cellHTML: false, cellText: false }));
    } catch (err) {
      if (err instanceof ErrorLibro) throw new BadRequestException(err.message);
      throw new BadRequestException("No se pudo abrir el archivo como Excel.");
    }

    const campo = await this.campoUuid(campoId);
    const resultado = await this.prisma.$transaction(async (tx) => {
      await this.serializar(tx, campo);
      const { porCodigo } = await this.bloquesDe(campo, tx);
      const sinBloque = new Set<string>();
      const bloqueDe = (codigo: string) => {
        const id = porCodigo.get(codigo);
        if (!id) sinBloque.add(codigo);
        return id;
      };

      // Productos: los que faltan se crean con las reglas del libro; los existentes no se tocan.
      const productos = await tx.fertProducto.findMany({ where: { campoId: campo }, select: { id: true, clave: true } });
      const productoDe = new Map(productos.filter((p) => p.clave).map((p) => [p.clave!, p.id]));
      let orden = productos.length;
      let productosNuevos = 0;
      for (const base of PRODUCTOS_BASE) {
        if (productoDe.has(base.clave)) continue;
        const { clave, ...reglas } = base;
        const creado = await tx.fertProducto.create({ data: { ...reglas, clave, campoId: campo, orden: orden++ }, select: { id: true } });
        productoDe.set(clave, creado.id);
        productosNuevos++;
      }

      // Aplicadores por nombre (sin distinguir mayúsculas).
      const aplicadores = await tx.fertAplicador.findMany({ where: { campoId: campo }, select: { id: true, nombre: true } });
      const aplicadorDe = new Map(aplicadores.map((a) => [a.nombre.toLowerCase(), a.id]));
      let aplicadoresNuevos = 0;
      for (const nombre of new Set(libro.aplicaciones.map((a) => a.aplicador).filter((n): n is string => !!n))) {
        if (aplicadorDe.has(nombre.toLowerCase())) continue;
        const creado = await tx.fertAplicador.create({ data: { campoId: campo, nombre }, select: { id: true } });
        aplicadorDe.set(nombre.toLowerCase(), creado.id);
        aplicadoresNuevos++;
      }

      // Datos del libro por bloque. La cuenta solo se pone si el bloque todavía no tiene una.
      for (const [codigo, b] of Object.entries(libro.bd)) {
        const bloqueId = bloqueDe(codigo);
        if (!bloqueId) continue;
        const cuentaHoja = libro.cuentasHoja[codigo] ?? null;
        const previo = await tx.fertBloque.findUnique({ where: { bloqueId }, select: { cuenta: true } });
        if (previo) {
          await tx.fertBloque.update({
            where: { bloqueId },
            data: { haLibro: b.ha, mmLibro: b.mm, cuentaHoja, ...(previo.cuenta == null ? { cuenta: b.cuenta } : {}) },
          });
        } else {
          await tx.fertBloque.create({ data: { bloqueId, cuenta: b.cuenta, haLibro: b.ha, mmLibro: b.mm, cuentaHoja } });
        }
      }

      // Programa de la asesoría.
      let dosis = 0;
      for (const sector of ["adulto", "clonal"] as const) {
        for (const [mes, porProducto] of Object.entries(libro.programa[sector])) {
          for (const [clave, valor] of Object.entries(porProducto)) {
            const productoId = productoDe.get(clave);
            if (!productoId || valor == null) continue;
            const id = { campoId: campo, sector, mes: aMes(mes), productoId };
            await tx.fertPrograma.upsert({ where: { campoId_sector_mes_productoId: id }, create: { ...id, dosis: valor }, update: { dosis: valor } });
            dosis++;
          }
        }
      }

      // Aplicaciones del libro: se reemplazan las de la temporada que trae este libro.
      const temporada = rangoTemporada(libro.anioInicio);
      const { count: reemplazadas } = await tx.fertAplicacion.deleteMany({
        where: { campoId: campo, origen: "libro", mes: { gte: aDia(temporada.desde), lt: aDia(temporada.hasta) } },
      });
      const filas = libro.aplicaciones.flatMap((a) => {
        const bloqueId = bloqueDe(a.bloque);
        const productoId = productoDe.get(a.producto);
        if (!bloqueId || !productoId) return [];
        return [
          {
            campoId: campo,
            bloqueId,
            productoId,
            mes: aMes(a.mes),
            fecha: a.fecha ? aDia(a.fecha) : null,
            cantidadReal: a.real,
            aplicadorId: a.aplicador ? (aplicadorDe.get(a.aplicador.toLowerCase()) ?? null) : null,
            origen: "libro",
            textoLibro: a.textoLibro,
          },
        ];
      });
      if (filas.length) await tx.fertAplicacion.createMany({ data: filas });

      const sha256 = createHash("sha256").update(contenido).digest("hex");
      const carga = { aplicaciones: filas.length, reemplazadas, usuarioId, creadoEn: new Date() };
      await tx.fertCarga.upsert({
        where: { campoId_sha256: { campoId: campo, sha256 } },
        create: {
          ...carga,
          campoId: campo,
          sha256,
          nombreArchivo: nombreDeArchivo(archivo.originalname),
          tamanoBytes: contenido.length,
          archivo: contenido,
          anioInicio: libro.anioInicio,
        },
        update: carga,
      });

      return { aplicaciones: filas.length, dosis, productos: productosNuevos, aplicadores: aplicadoresNuevos, sinBloque: [...sinBloque].sort() };
    }, TRANSACCION);

    return { ...resultado, datos: await this.datos(campoId) };
  }
}
