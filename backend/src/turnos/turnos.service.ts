import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { FUENTE_DATOS, type FuenteDatos } from "../datos/fuente-datos";
import { PlanificacionService } from "../planificacion/planificacion.service";
import { generarProgramaDiario, horasDelDia } from "../programa-diario/programa-diario.logic";
import { lunesDe } from "../lib/fecha";
import {
  riegoParaTurnos,
  sumarDias,
  TurnosInvalidos,
  validarTurnos,
  type ProgramaParaTurnos,
  type TurnosRiegoDia,
} from "./turnos.logic";

const aDia = (iso: string) => new Date(`${iso}T00:00:00Z`);
const deDia = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Turnos de un campo: se guardan completos en una fila (JSON), como los edita
 * la pantalla. Lo que nunca se guardó vuelve como `{}` y la pantalla parte
 * con las reglas y festivos por defecto.
 */
@Injectable()
export class TurnosService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(FUENTE_DATOS) private readonly fuente: FuenteDatos,
    private readonly plan: PlanificacionService,
  ) {}

  private async campoUuid(campoId: string): Promise<string> {
    const campo = await this.prisma.campo.findUnique({ where: { codigo: campoId }, select: { id: true } });
    if (!campo) throw new NotFoundException(`Campo ${campoId} no existe`);
    return campo.id;
  }

  async datos(campoId: string): Promise<unknown> {
    const campo = await this.campoUuid(campoId);
    const fila = await this.prisma.turnosCampo.findUnique({ where: { campoId: campo }, select: { datos: true } });
    return fila?.datos ?? {};
  }

  async guardar(campoId: string, body: unknown, usuarioId: string | null): Promise<unknown> {
    let datos: Record<string, unknown>;
    try {
      datos = validarTurnos(body);
    } catch (e) {
      if (e instanceof TurnosInvalidos) throw new BadRequestException(e.message);
      throw e;
    }
    const campo = await this.campoUuid(campoId);
    const json = datos as Prisma.InputJsonObject;
    const fila = await this.prisma.turnosCampo.upsert({
      where: { campoId: campo },
      create: { campoId: campo, datos: json, actualizadoPor: usuarioId },
      update: { datos: json, actualizadoPor: usuarioId },
      select: { datos: true },
    });
    return fila.datos;
  }

  /**
   * Riego por día calendario. Cada día de programación sale de lo guardado en
   * la programación diaria; si ese día no tiene nada guardado, del automático
   * armado con las horas de la planificación (lo mismo que propone la
   * programación diaria al abrir ese día). No guarda nada.
   */
  async riego(campoId: string, desde: string, hasta: string): Promise<TurnosRiegoDia[]> {
    const campo = await this.campoUuid(campoId);
    // La programación del día F empieza a las 17:00 de F-1: el último día pide la del siguiente.
    const fin = sumarDias(hasta, 1);
    const lunesLista: string[] = [];
    for (let l = lunesDe(desde); l <= fin; l = sumarDias(l, 7)) lunesLista.push(l);

    const [guardados, bloques, semanas] = await Promise.all([
      this.prisma.programaDiario.findMany({
        where: { campoId: campo, fecha: { gte: aDia(desde), lte: aDia(fin) } },
        select: { fecha: true, turnos: { select: { horaInicio: true, _count: { select: { bloques: true } } } } },
      }),
      this.fuente.bloques(campoId),
      Promise.all(lunesLista.map((l) => this.plan.planSemana(campoId, l))),
    ]);

    const programas: ProgramaParaTurnos[] = guardados.map((p) => ({
      fecha: deDia(p.fecha),
      origen: "programa",
      turnos: p.turnos.map((t) => ({ horaInicio: t.horaInicio, bloques: t._count.bloques })),
    }));
    const conGuardado = new Set(programas.map((p) => p.fecha));
    const caudal = new Map(bloques.map((b) => [b.codigo, b.caudalLs]));
    const horas = horasDelDia([]);

    for (const s of semanas) {
      s.dias.forEach((fecha, i) => {
        if (fecha < desde || fecha > fin || conGuardado.has(fecha)) return;
        const bloquesPorSector: Record<string, string[]> = {};
        for (const b of bloques) if ((s.horas[b.codigo]?.[i] ?? 0) > 0) (bloquesPorSector[b.sector] ??= []).push(b.codigo);
        if (!Object.keys(bloquesPorSector).length) return;
        const auto = generarProgramaDiario(bloquesPorSector, caudal, horas);
        programas.push({
          fecha,
          origen: "planificacion",
          turnos: auto.turnos.map((t) => ({ horaInicio: horas[t.orden], bloques: t.bloques.length })),
        });
      });
    }
    return riegoParaTurnos(programas, desde, hasta);
  }
}
