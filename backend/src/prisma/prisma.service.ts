import { Injectable, Logger, OnModuleInit } from "@nestjs/common";
import { PrismaClient } from "@prisma/client";

/**
 * Cliente Prisma. Postgres es la fuente de todos los datos (riego, usuarios,
 * planes). La conexión se intenta en segundo plano: si la base no está, la API
 * arranca igual pero las rutas de datos responden error hasta que vuelva.
 * Para producción, fijar el tamaño del pool en DATABASE_URL (`?connection_limit=20`).
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleInit {
  private readonly log = new Logger(PrismaService.name);

  onModuleInit() {
    this.$connect()
      .then(() => this.log.log("Conectado a Postgres"))
      .catch(() =>
        this.log.error("Sin conexión a Postgres: revisa DATABASE_URL. La app no puede servir datos sin la base."),
      );
  }
}
