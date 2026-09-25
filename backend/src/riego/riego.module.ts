import { Module } from "@nestjs/common";
import { RiegoController } from "./riego.controller";
import { RiegoService } from "./riego.service";
import { RiegoStore } from "./riego-store";
import { PlanificacionModule } from "../planificacion/planificacion.module";

@Module({
  imports: [PlanificacionModule], // para PlanStore (override de riego largo + plan semanal)
  controllers: [RiegoController],
  // RiegoStore no necesita importar PrismaModule: es @Global (ver prisma.module.ts).
  providers: [RiegoService, RiegoStore],
})
export class RiegoModule {}
