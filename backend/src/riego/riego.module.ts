import { Module } from "@nestjs/common";
import { RiegoController } from "./riego.controller";
import { RiegoService } from "./riego.service";
import { PlanificacionModule } from "../planificacion/planificacion.module";

@Module({
  imports: [PlanificacionModule], // para PlanStore (override de riego largo)
  controllers: [RiegoController],
  providers: [RiegoService],
})
export class RiegoModule {}
