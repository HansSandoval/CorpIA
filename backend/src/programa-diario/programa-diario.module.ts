import { Module } from "@nestjs/common";
import { PlanificacionModule } from "../planificacion/planificacion.module";
import { ProgramaDiarioController } from "./programa-diario.controller";
import { ProgramaDiarioService } from "./programa-diario.service";
import { ProgramaDiarioStore } from "./programa-diario.store";

@Module({
  // La planificación da el riego de cada día y, con él, a qué hora parte el siguiente.
  imports: [PlanificacionModule],
  controllers: [ProgramaDiarioController],
  providers: [ProgramaDiarioService, ProgramaDiarioStore],
  exports: [ProgramaDiarioService],
})
export class ProgramaDiarioModule {}
