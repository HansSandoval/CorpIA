/**
 * Persistencia de la programación diaria. Mismo patrón que `PlanStore`:
 * Postgres (Prisma) si hay conexión — `programa_diario` + `programa_diario_turno`
 * + `programa_diario_bloque` (normalizada: solo turnos/asignaciones con
 * contenido, así un día típico son ~10-20 filas y la tabla no crece pesada) —
 * si no, JSON bajo `backend/.data/programa-diario/` (Fase 1 sin base).
 */
import { ConflictException, Injectable, Logger } from "@nestjs/common";
import { join } from "node:path";
import { PrismaService } from "../prisma/prisma.service";
import { escribirJsonAtomico, leerJson } from "../lib/archivo-atomico";

export interface TurnoGuardado {
  orden: number;
  horaInicio: string;
  bloques: string[]; // códigos
}

export interface ProgramaGuardado {
  turnos: TurnoGuardado[];
  nota: string | null;
  actualizadoEn?: string;
}

// `DATA_DIR` opcional — para que los tests no escriban en el `.data/` real
// del proyecto. Sin la variable, se comporta exactamente igual que antes.
const RAIZ = process.env.DATA_DIR ?? join(__dirname, "..", "..", ".data");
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
    return Array.isArray(raw) ? { turnos: raw, nota: null } : raw; // Array.isArray: formato antiguo, sin nota
  }

  async guardar(
    campoId: string,
    fecha: string,
    turnos: TurnoGuardado[],
    nota: string | null,
    siVersion?: string,
  ): Promise<void> {
    if (await this.conPrisma()) {
      const uuid = await this.campoUuid(campoId);
      if (uuid) return this.guardarPrisma(uuid, fecha, turnos, nota, siVersion);
    }
    // El fallback de archivo no implementa bloqueo optimista — ver la misma
    // nota en `PlanStore.guardarPlan`.
    this.escribirArchivo(this.archivo(campoId, fecha), { turnos, nota });
  }

  private async leerPrisma(campoUuid: string, fecha: string): Promise<ProgramaGuardado | null> {
    // `nota` existe en la BD desde la migración `asegurar_nota_y_horas_disponibles`.
    const prog = await this.prisma.programaDiario.findUnique({
      where: { campoId_fecha: { campoId: campoUuid, fecha: new Date(fecha) } },
      select: {
        actualizadoEn: true,
        nota: true,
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
      turnos: prog.turnos.map((t) => ({
        orden: t.orden,
        horaInicio: t.horaInicio,
        bloques: t.bloques.map((b) => b.bloque.codigo),
      })),
      nota: prog.nota,
      actualizadoEn: prog.actualizadoEn.toISOString(),
    };
  }

  private async guardarPrisma(
    campoUuid: string,
    fecha: string,
    turnos: TurnoGuardado[],
    nota: string | null,
    siVersion?: string,
  ): Promise<void> {
    if (siVersion) {
      const actual = await this.prisma.programaDiario.findUnique({
        where: { campoId_fecha: { campoId: campoUuid, fecha: new Date(fecha) } },
        select: { actualizadoEn: true },
      });
      if (actual && actual.actualizadoEn.toISOString() !== siVersion) {
        throw new ConflictException(
          "Esta programación cambió desde que la cargaste — recárgala antes de guardar de nuevo.",
        );
      }
    }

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
