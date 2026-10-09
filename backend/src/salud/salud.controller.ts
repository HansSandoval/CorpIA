import { Controller, Get, ServiceUnavailableException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";

/**
 * Chequeo de salud para monitoreo y el healthcheck del contenedor. Público y
 * sin datos: solo dice si la API responde y si la base contesta. No requiere
 * sesión ni cuenta de usuario.
 */
@Controller("salud")
export class SaludController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async salud() {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
    } catch {
      throw new ServiceUnavailableException("Base de datos no disponible.");
    }
    return { estado: "ok", base: "ok" };
  }
}
