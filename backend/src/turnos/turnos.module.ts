import { Module } from "@nestjs/common";
import { PlanificacionModule } from "../planificacion/planificacion.module";
import { TurnosController } from "./turnos.controller";
import { TurnosService } from "./turnos.service";

@Module({
  // PrismaModule y AuthModule son @Global; la planificación da el riego de cada día.
  imports: [PlanificacionModule],
  controllers: [TurnosController],
  providers: [TurnosService],
})
export class TurnosModule {}
