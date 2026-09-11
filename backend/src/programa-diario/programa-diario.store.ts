/**
 * Persistencia de la programación diaria. Mismo patrón que `PlanStore`:
 * Postgres (Prisma) si hay conexión — `programa_diario` + `programa_diario_turno`
 * + `programa_diario_bloque` (normalizada: solo turnos/asignaciones con
 * contenido, así un día típico son ~10-20 filas y la tabla no crece pesada) —
 * si no, JSON bajo `backend/.data/programa-diario/` (Fase 1 sin base).
 */
import { Injectable, Logger } from "@nestjs/common";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { PrismaService } from "../prisma/prisma.service";

export interface TurnoGuardado {
  orden: number;
  horaInicio: string;
  bloques: string[]; // códigos
}

export interface ProgramaGuardado {
  turnos: TurnoGuardado[];
  nota: string | null;
}

const RAIZ = join(__dirname, "..", "..", ".data");
const claveArchivo = (s: string) => s.replace(/[^\w.-]/g, "_");

@Injectable()
export class ProgramaDiarioStore {
  private readonly log = new Logger(ProgramaDiarioStore.name);
  private prismaOk: boolean | null = null;

  constructor(private readonly prisma: PrismaService) {}

  private async conPrisma(): Promise<boolean> {
    if (this.prismaOk !== null) return this.prismaOk;
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      this.prismaOk = true;
    } catch {
      this.prismaOk = false;
      this.log.log("Programa diario: persistiendo en archivo (.data/) — sin Postgres");
    }
    return this.prismaOk;
  }

  private async campoUuid(campoId: string): Promise<string | null> {
    const campo =
      (await this.prisma.campo.findUnique({ where: { codigo: campoId } })) ??
      (await this.prisma.campo.findFirst());
    return campo?.id ?? null;
  }

  private leerArchivo<T>(rel: string, fallback: T): T {
    try {
      const ruta = join(RAIZ, rel);
      if (!existsSync(ruta)) return fallback;
      return JSON.parse(readFileSync(ruta, "utf-8")) as T;
    } catch (err) {
      this.log.warn(`No se pudo leer ${rel}: ${(err as Error).message}`);
      return fallback;
    }
  }
  private escribirArchivo(rel: string, data: unknown): void {
    const ruta = join(RAIZ, rel);
    mkdirSync(dirname(ruta), { recursive: true });
    writeFileSync(ruta, JSON.stringify(data, null, 2), "utf-8");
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
    return Array.isArray(raw) ? { turnos: raw, nota: null } : raw; // Array.isArray: formato antiguo, sin nota
  }

  async guardar(campoId: string, fecha: string, turnos: TurnoGuardado[], nota: string | null): Promise<void> {
    if (await this.conPrisma()) {
      const uuid = await this.campoUuid(campoId);
      if (uuid) return this.guardarPrisma(uuid, fecha, turnos, nota);
    }
    this.escribirArchivo(this.archivo(campoId, fecha), { turnos, nota });
  }

  private async leerPrisma(campoUuid: string, fecha: string): Promise<ProgramaGuardado | null> {
    const prog = await this.prisma.programaDiario.findUnique({
      where: { campoId_fecha: { campoId: campoUuid, fecha: new Date(fecha) } },
      include: {
        turnos: {
          orderBy: { orden: "asc" },
          include: { bloques: { include: { bloque: { select: { codigo: true } } } } },
        },
      },
    });
    if (!prog) return null;
    return {
      turnos: prog.turnos.map((t) => ({
        orden: t.orden,
        horaInicio: t.horaInicio,
        bloques: t.bloques.map((b) => b.bloque.codigo),
      })),
      nota: prog.nota ?? null,
    };
  }

  private async guardarPrisma(
    campoUuid: string,
    fecha: string,
    turnos: TurnoGuardado[],
    nota: string | null,
  ): Promise<void> {
    const bloques = await this.prisma.bloque.findMany({
      where: { campoId: campoUuid },
      select: { id: true, codigo: true },
    });
    const uuidByCode = new Map(bloques.map((b) => [b.codigo, b.id]));

    const prog = await this.prisma.programaDiario.upsert({
      where: { campoId_fecha: { campoId: campoUuid, fecha: new Date(fecha) } },
      create: { campoId: campoUuid, fecha: new Date(fecha), nota },
      update: { nota },
    });

    // Reemplazo completo del día: es chico (~10-20 filas) y así no hay que
    // diffear turno por turno.
    await this.prisma.$transaction(async (tx) => {
      await tx.programaDiarioTurno.deleteMany({ where: { programaId: prog.id } });
      for (const t of turnos) {
        if (!t.bloques.length) continue;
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
    });
  }
}
