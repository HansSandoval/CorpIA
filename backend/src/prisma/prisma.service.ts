import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";

/**
 * Cliente Prisma. Hoy solo se usa desde `prisma/seed.ts`; los servicios todavía
 * leen del Excel vía `DatosService`. Cuando cada `*.repository.ts` migre a
 * Prisma, se inyecta acá.
 *
 * La conexión se intenta en segundo plano para no bloquear el arranque cuando
 * Postgres no está corriendo (Fase 1 funciona sin base).
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  private readonly log = new Logger(PrismaService.name);

  onModuleInit() {
    this.$connect()
      .then(() => this.log.log("Conectado a Postgres"))
      .catch(() =>
        this.log.warn(
          "Sin conexión a Postgres — Fase 1 funciona igual (datos del Excel). Corre `npm run db:up` para la base.",
        ),
      );
  }
}
