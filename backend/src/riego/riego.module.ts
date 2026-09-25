import { Module } from "@nestjs/common";
import { RiegoController } from "./riego.controller";
import { RiegoService } from "./riego.service";
import { RiegoStore } from "./riego-store";
import { SimuladorRiegoService } from "./simulador-riego.service";
import { PlanificacionModule } from "../planificacion/planificacion.module";

@Module({
  imports: [PlanificacionModule], // para PlanStore (override de riego largo + plan semanal)
  controllers: [RiegoController],
  // RiegoStore no necesita importar PrismaModule: es @Global (ver prisma.module.ts).
  providers: [RiegoService, RiegoStore, SimuladorRiegoService],
  exports: [RiegoService], // el resumen ejecutivo arma su sección de riego con la misma comparación
})
export class RiegoModule {}
