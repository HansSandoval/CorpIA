import {
  CallHandler,
  ExecutionContext,
  Global,
  Injectable,
  Logger,
  Module,
  NestInterceptor,
} from "@nestjs/common";
import { APP_INTERCEPTOR, Reflector } from "@nestjs/core";
import type { Request } from "express";
import { Prisma } from "@prisma/client";
import { tap, type Observable } from "rxjs";
import { PrismaService } from "../prisma/prisma.service";
import type { EntradaAuditoria } from "../contracts";

export interface EventoAuditoria {
  usuarioId?: string | null;
  accion: string;
  campo?: string | null;
  detalle?: Record<string, unknown>;
  ip?: string | null;
}

/** Bitácora inmutable (tabla `auditoria`): solo se inserta. */
@Injectable()
export class AuditoriaService {
  private readonly log = new Logger(AuditoriaService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** No bloquea ni lanza: si la bitácora falla, la acción del usuario ya ocurrió y no se revierte. */
  registrar(e: EventoAuditoria): void {
    this.prisma.auditoria
      .create({
        data: {
          usuarioId: e.usuarioId ?? null,
          accion: e.accion.slice(0, 60),
          campo: e.campo ?? null,
          detalle: (e.detalle as Prisma.InputJsonValue) ?? undefined,
          ip: e.ip?.slice(0, 64) ?? null,
        },
      })
      .catch((err: Error) => this.log.warn(`No se pudo registrar auditoría (${e.accion}): ${err.message}`));
  }

  async listar(limite: number, usuarioId?: string): Promise<EntradaAuditoria[]> {
    const filas = await this.prisma.auditoria.findMany({
      where: usuarioId ? { usuarioId } : undefined,
      orderBy: { creadoEn: "desc" },
      take: Math.min(Math.max(limite, 1), 500),
      include: { usuario: { select: { email: true } } },
    });
    return filas.map((f) => ({
      id: f.id.toString(),
      fecha: f.creadoEn.toISOString(),
      usuario: f.usuario?.email ?? null,
      accion: f.accion,
      campo: f.campo,
      detalle: f.detalle,
      ip: f.ip,
    }));
  }
}

export function ipDe(req: Request): string | null {
  return req.ip ?? req.socket?.remoteAddress ?? null;
}

/**
 * Registra toda escritura exitosa (POST/PUT/PATCH/DELETE) hecha por un
 * usuario autenticado sobre `/campos/:campoId/...`. No guarda el cuerpo (un
 * plan semanal pesa decenas de KB): quién, qué ruta, qué campo, cuándo, IP.
 * Las acciones de auth y de usuarios se registran con más detalle en sus
 * propios servicios.
 */
@Injectable()
export class AuditoriaInterceptor implements NestInterceptor {
  constructor(
    private readonly auditoria: AuditoriaService,
    private readonly reflector: Reflector,
  ) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = ctx.switchToHttp().getRequest<Request & { usuario?: { id: string } }>();
    const escritura = ["POST", "PUT", "PATCH", "DELETE"].includes(req.method);
    const campo = (req.params as Record<string, string> | undefined)?.campoId;
    const soloCalculo = this.reflector.get<boolean>("soloCalculo", ctx.getHandler());
    if (!escritura || !campo || soloCalculo) return next.handle();
    return next.handle().pipe(
      tap(() => {
        const ruta = (req.route as { path?: string } | undefined)?.path ?? req.path;
        this.auditoria.registrar({
          usuarioId: req.usuario?.id,
          accion: `${req.method} ${ruta}`,
          campo,
          detalle: { query: req.query },
          ip: ipDe(req),
        });
      }),
    );
  }
}

@Global()
@Module({
  providers: [AuditoriaService, { provide: APP_INTERCEPTOR, useClass: AuditoriaInterceptor }],
  exports: [AuditoriaService],
})
export class AuditoriaModule {}
