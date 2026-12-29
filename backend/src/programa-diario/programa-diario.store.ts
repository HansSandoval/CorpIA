/**
 * Persistencia de la programación diaria. Mismo patrón que `PlanStore`:
 * Postgres (Prisma) si hay conexión — `programa_diario` + `programa_diario_turno`
 * + `programa_diario_bloque` (normalizada: solo los turnos que el servicio
 * entrega — con bloques o con la hora cambiada —, así un día típico son
 * ~10-20 filas y la tabla no crece pesada) —
 * si no, JSON bajo `backend/.data/programa-diario/` (Fase 1 sin base).
 */
import { Injectable, Logger } from "@nestjs/common";
import { join } from "node:path";
import { PrismaService } from "../prisma/prisma.service";
import { escribirJsonAtomico, leerJson } from "../lib/archivo-atomico";
import { nuevoEstadoPostgres, postgresDisponible } from "../lib/persistencia";
import { exigirVersion } from "../lib/version";
import { sumarDias } from "../lib/fecha";

export interface TurnoGuardado {
  orden: number;
  horaInicio: string;
  bloques: string[]; // códigos
}

export interface ProgramaGuardado {
  /** Hora en que parte el día; null = formato anterior (ver `programa-diario.logic.ts`). */
  inicio: string | null;
  turnos: TurnoGuardado[];
  nota: string | null;
  actualizadoEn?: string;
}

export interface DiaAGuardar {
  fecha: string;
  inicio: string | null;
  turnos: TurnoGuardado[];
  /** null = sin texto; undefined = dejar el que ya tenía ese día. */
  nota: string | null | undefined;
  siVersion?: string;
}

// `DATA_DIR` opcional — para que los tests no escriban en el `.data/` real
// del proyecto. Sin la variable, se comporta exactamente igual que antes.
const RAIZ = process.env.DATA_DIR ?? join(__dirname, "..", "..", ".data");
const claveArchivo = (s: string) => s.replace(/[^\w.-]/g, "_");

@Injectable()
export class ProgramaDiarioStore {
  private readonly log = new Logger(ProgramaDiarioStore.name);
  private readonly estado = nuevoEstadoPostgres();

  constructor(private readonly prisma: PrismaService) {}

  private conPrisma(): Promise<boolean> {
    return postgresDisponible(this.prisma, this.estado, this.log, 'Programa diario');
  }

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

  private leerArchivo<T>(rel: string, fallback: T): T {
    return leerJson(join(RAIZ, rel), fallback);
  }
  private escribirArchivo(rel: string, data: unknown): void {
    escribirJsonAtomico(join(RAIZ, rel), data);
  }
  private archivo = (campoId: string, fecha: string) =>
    join("programa-diario", `${claveArchivo(campoId)}__${claveArchivo(fecha)}.json`);

  async leer(campoId: string, fecha: string): Promise<ProgramaGuardado | null> {
    if (await this.conPrisma()) {
      const uuid = await this.campoUuid(campoId);
      if (uuid) return this.leerPrisma(uuid, fecha);
    }
    const raw = this.leerArchivo<TurnoGuardado[] | ProgramaGuardado | null>(this.archivo(campoId, fecha), null);
    if (raw == null) return null;
    // Array.isArray: formato antiguo, sin nota; los archivos de antes tampoco traen `inicio`.
    return Array.isArray(raw) ? { turnos: raw, nota: null, inicio: null } : { ...raw, inicio: raw.inicio ?? null };
  }

  /** Horas con riego de cada día guardado entre dos fechas (los días sin nada guardado no vienen). */
  async leerRango(campoId: string, desde: string, hasta: string): Promise<Map<string, { inicio: string | null; horasConRiego: string[] }>> {
    const out = new Map<string, { inicio: string | null; horasConRiego: string[] }>();
    const uuid = (await this.conPrisma()) ? await this.campoUuid(campoId) : null;
    if (uuid) {
      const filas = await this.prisma.programaDiario.findMany({
        where: { campoId: uuid, fecha: { gte: new Date(desde), lte: new Date(hasta) } },
        select: { fecha: true, inicio: true, turnos: { select: { horaInicio: true, _count: { select: { bloques: true } } } } },
      });
      for (const p of filas) {
        out.set(p.fecha.toISOString().slice(0, 10), {
          inicio: p.inicio ?? null,
          horasConRiego: p.turnos.filter((t) => t._count.bloques > 0).map((t) => t.horaInicio),
        });
      }
      return out;
    }
    for (let f = desde; f <= hasta; f = sumarDias(f, 1)) {
      const p = await this.leer(campoId, f);
      if (p) out.set(f, { inicio: p.inicio, horasConRiego: p.turnos.filter((t) => t.bloques.length > 0).map((t) => t.horaInicio) });
    }
    return out;
  }

  /**
   * Guarda uno o más días: o quedan todos, o ninguno (mover un riego de un día a otro
   * toca los dos). Devuelve la versión escrita de cada día (vacío en modo archivo).
   */
  async guardar(campoId: string, dias: DiaAGuardar[]): Promise<Map<string, string>> {
    if (await this.conPrisma()) {
      const uuid = await this.campoUuid(campoId);
      if (uuid) return this.guardarPrisma(uuid, dias);
    }
    // El fallback de archivo no implementa bloqueo optimista — ver la misma
    // nota en `PlanStore.guardarPlan`.
    for (const d of dias) {
      const nota = d.nota === undefined ? ((await this.leer(campoId, d.fecha))?.nota ?? null) : d.nota;
      this.escribirArchivo(this.archivo(campoId, d.fecha), { inicio: d.inicio, turnos: d.turnos, nota });
    }
    return new Map();
  }

  private async leerPrisma(campoUuid: string, fecha: string): Promise<ProgramaGuardado | null> {
    // `nota` existe en la BD desde la migración `asegurar_nota_y_horas_disponibles`.
    const prog = await this.prisma.programaDiario.findUnique({
      where: { campoId_fecha: { campoId: campoUuid, fecha: new Date(fecha) } },
      select: {
        actualizadoEn: true,
        nota: true,
        inicio: true,
        turnos: {
          orderBy: { orden: "asc" },
          select: {
            orden: true,
            horaInicio: true,
            bloques: { select: { bloque: { select: { codigo: true } } } },
          },
        },
      },
    });
    if (!prog) return null;
    return {
      inicio: prog.inicio,
      turnos: prog.turnos.map((t) => ({
        orden: t.orden,
        horaInicio: t.horaInicio,
        bloques: t.bloques.map((b) => b.bloque.codigo),
      })),
      nota: prog.nota,
      actualizadoEn: prog.actualizadoEn.toISOString(),
    };
  }

  private async guardarPrisma(campoUuid: string, dias: DiaAGuardar[]): Promise<Map<string, string>> {
    const versiones = new Map<string, string>();
    // Siempre en orden de fecha: dos movimientos cruzados no se quedan esperando uno al otro.
    const ordenados = [...dias].sort((a, b) => a.fecha.localeCompare(b.fecha));
    await this.prisma.$transaction(
      async (tx) => {
        const bloques = await tx.bloque.findMany({ where: { campoId: campoUuid }, select: { id: true, codigo: true } });
        const uuidByCode = new Map(bloques.map((b) => [b.codigo, b.id]));

        for (const d of ordenados) {
          const campoId_fecha = { campoId: campoUuid, fecha: new Date(d.fecha) };
          const clave = `${campoUuid} ${d.fecha}`;
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('programa_diario'), hashtext(${clave}))`;
          const actual = await tx.programaDiario.findUnique({ where: { campoId_fecha }, select: { actualizadoEn: true } });
          exigirVersion(actual?.actualizadoEn, d.siVersion, `El programa del ${d.fecha.split("-").reverse().join("-")}`);

          const prog = await tx.programaDiario.upsert({
            where: { campoId_fecha },
            create: { ...campoId_fecha, inicio: d.inicio, nota: d.nota ?? null },
            update: { inicio: d.inicio, nota: d.nota, actualizadoEn: new Date() },
          });
          versiones.set(d.fecha, prog.actualizadoEn.toISOString());

          // Reemplazo completo del día: es chico (~10-20 filas) y así no hay que
          // diffear turno por turno.
          await tx.programaDiarioTurno.deleteMany({ where: { programaId: prog.id } });
          for (const t of d.turnos) {
            const turno = await tx.programaDiarioTurno.create({
              data: { programaId: prog.id, orden: t.orden, horaInicio: t.horaInicio },
            });
            const ids = t.bloques.map((c) => uuidByCode.get(c)).filter((id): id is string => !!id);
            if (ids.length) {
              await tx.programaDiarioBloque.createMany({
                data: ids.map((bloqueId) => ({ turnoId: turno.id, bloqueId })),
              });
            }
          }
        }
      },
      { maxWait: 10_000, timeout: 30_000 },
    );
    return versiones;
  }
}
