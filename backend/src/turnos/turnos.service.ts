import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { riegoParaTurnos, sumarDias, TurnosInvalidos, validarTurnos, type TurnosRiegoDia } from "./turnos.logic";

const aDia = (iso: string) => new Date(`${iso}T00:00:00Z`);
const deDia = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Turnos de un campo: se guardan completos en una fila (JSON), como los edita
 * la pantalla. Lo que nunca se guardó vuelve como `{}` y la pantalla parte
 * con las reglas y festivos por defecto.
 */
@Injectable()
export class TurnosService {
  constructor(private readonly prisma: PrismaService) {}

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

  /** Riego por día calendario, desde la programación diaria guardada. */
  async riego(campoId: string, desde: string, hasta: string): Promise<TurnosRiegoDia[]> {
    const campo = await this.campoUuid(campoId);
    const programas = await this.prisma.programaDiario.findMany({
      where: { campoId: campo, fecha: { gte: aDia(desde), lte: aDia(sumarDias(hasta, 1)) } },
      select: { fecha: true, turnos: { select: { horaInicio: true, _count: { select: { bloques: true } } } } },
    });
    return riegoParaTurnos(
      programas.map((p) => ({ fecha: deDia(p.fecha), turnos: p.turnos.map((t) => ({ horaInicio: t.horaInicio, bloques: t._count.bloques })) })),
      desde,
      hasta,
    );
  }
}
