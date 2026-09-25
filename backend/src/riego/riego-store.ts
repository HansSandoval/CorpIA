/**
 * Persistencia del registro real de riego (`registro_riego`). Mismo patrón
 * que `PlanStore`/`ProgramaDiarioStore`: Postgres (Prisma) si hay conexión,
 * si no JSON bajo `backend/.data/`.
 *
 * Esto es lo que en Fase 2 alimentan el informe .xls del ICC o
 * `/api/accumulation/valves` de su API REST — hoy solo carga manual. Ver
 * `ARQUITECTURA_FASE1.md` §5.2/§5.3 y `comparacion.logic.ts`.
 */
import { Injectable, Logger } from "@nestjs/common";
import { join } from "node:path";
import { PrismaService } from "../prisma/prisma.service";
import { escribirJsonAtomico, leerJson } from "../lib/archivo-atomico";
import type { FuenteRegistro } from "../contracts";

export interface RegistroGuardado {
  bloqueId: string; // código
  fecha: string; // ISO
  horasRiego: number;
  /** Nunca `simulado`: el riego simulado no se guarda, se calcula al vuelo. */
  fuente: Exclude<FuenteRegistro, "simulado">;
  esRiegoLargo: boolean;
}

const RAIZ = process.env.DATA_DIR ?? join(__dirname, "..", "..", ".data");
const claveArchivo = (s: string) => s.replace(/[^\w.-]/g, "_");

@Injectable()
export class RiegoStore {
  private readonly log = new Logger(RiegoStore.name);
  private prismaOk: boolean | null = null;

  constructor(private readonly prisma: PrismaService) {}

  private async conPrisma(): Promise<boolean> {
    if (this.prismaOk !== null) return this.prismaOk;
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      this.prismaOk = true;
    } catch {
      this.prismaOk = false;
      this.log.log("Registro de riego: persistiendo en archivo (.data/) — sin Postgres");
    }
    return this.prismaOk;
  }

  private async campoUuid(campoId: string): Promise<string | null> {
    const campo = await this.prisma.campo.findUnique({ where: { codigo: campoId } });
    return campo?.id ?? null;
  }

  private archivo = (campoId: string) => join("registro-riego", `${claveArchivo(campoId)}.json`);

  private leerArchivo(campoId: string): RegistroGuardado[] {
    return leerJson<RegistroGuardado[]>(join(RAIZ, this.archivo(campoId)), []);
  }
  private escribirArchivo(campoId: string, filas: RegistroGuardado[]): void {
    escribirJsonAtomico(join(RAIZ, this.archivo(campoId)), filas);
  }

  /** Registro entre `desde` y `hasta` (ISO, inclusive). Sin filtro de fecha si se omiten. */
  async leer(campoId: string, desde?: string, hasta?: string): Promise<RegistroGuardado[]> {
    let filas: RegistroGuardado[];
    if (await this.conPrisma()) {
      const uuid = await this.campoUuid(campoId);
      filas = uuid ? await this.leerPrisma(uuid, desde, hasta) : [];
    } else {
      filas = this.leerArchivo(campoId);
    }
    return filas.filter((f) => (!desde || f.fecha >= desde) && (!hasta || f.fecha <= hasta));
  }

  /** Upsert de una fila (bloqueId = código). */
  async guardar(campoId: string, fila: RegistroGuardado): Promise<void> {
    if (await this.conPrisma()) {
      const uuid = await this.campoUuid(campoId);
      if (uuid) return this.guardarPrisma(uuid, fila);
    }
    const filas = this.leerArchivo(campoId);
    const idx = filas.findIndex((f) => f.bloqueId === fila.bloqueId && f.fecha === fila.fecha);
    if (idx >= 0) filas[idx] = fila;
    else filas.push(fila);
    this.escribirArchivo(campoId, filas);
  }

  private async leerPrisma(campoUuid: string, desde?: string, hasta?: string): Promise<RegistroGuardado[]> {
    const filas = await this.prisma.registroRiego.findMany({
      where: {
        bloque: { campoId: campoUuid },
        ...(desde || hasta
          ? { fecha: { ...(desde ? { gte: new Date(desde) } : {}), ...(hasta ? { lte: new Date(hasta) } : {}) } }
          : {}),
      },
      select: {
        fecha: true,
        horasRiego: true,
        fuente: true,
        esRiegoLargo: true,
        bloque: { select: { codigo: true } },
      },
    });
    return filas.map((f) => ({
      bloqueId: f.bloque.codigo,
      fecha: f.fecha.toISOString().slice(0, 10),
      horasRiego: Number(f.horasRiego),
      fuente: f.fuente,
      esRiegoLargo: f.esRiegoLargo,
    }));
  }

  private async guardarPrisma(campoUuid: string, fila: RegistroGuardado): Promise<void> {
    const bloque = await this.prisma.bloque.findUnique({
      where: { campoId_codigo: { campoId: campoUuid, codigo: fila.bloqueId } },
      select: { id: true },
    });
    if (!bloque) {
      this.log.warn(`guardar(): bloque ${fila.bloqueId} no existe en el campo — se ignora`);
      return;
    }
    await this.prisma.registroRiego.upsert({
      where: { bloqueId_fecha: { bloqueId: bloque.id, fecha: new Date(fila.fecha) } },
      create: {
        bloqueId: bloque.id,
        fecha: new Date(fila.fecha),
        horasRiego: fila.horasRiego,
        fuente: fila.fuente,
        esRiegoLargo: fila.esRiegoLargo,
      },
      update: {
        horasRiego: fila.horasRiego,
        fuente: fila.fuente,
        esRiegoLargo: fila.esRiegoLargo,
      },
    });
  }
}
