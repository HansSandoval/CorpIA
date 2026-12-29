import { Module } from "@nestjs/common";
import { ProgramaDiarioModule } from "../programa-diario/programa-diario.module";
import { TurnosController } from "./turnos.controller";
import { TurnosService } from "./turnos.service";

@Module({
  // PrismaModule y AuthModule son @Global; la programación diaria da el riego de cada día.
  imports: [ProgramaDiarioModule],
  controllers: [TurnosController],
  providers: [TurnosService],
})
export class TurnosModule {}
