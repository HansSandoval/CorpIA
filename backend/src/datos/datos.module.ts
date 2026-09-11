import { Global, Module } from "@nestjs/common";
import { DatosService } from "./datos.service";

/**
 * Global para que cualquier módulo lo inyecte sin re-importarlo. Es andamiaje de
 * Fase 1 — desaparece cuando los repositorios lean de Prisma.
 */
@Global()
@Module({
  providers: [DatosService],
  exports: [DatosService],
})
export class DatosModule {}
