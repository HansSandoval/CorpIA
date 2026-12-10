import { Module } from "@nestjs/common";
import { PlanificacionController } from "./planificacion.controller";
import { PlanificacionService } from "./planificacion.service";
import { PlanStore } from "./plan-store";

@Module({
  controllers: [PlanificacionController],
  providers: [PlanificacionService, PlanStore],
  exports: [PlanStore, PlanificacionService],
})
export class PlanificacionModule {}
