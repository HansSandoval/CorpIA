import { Module } from "@nestjs/common";
import { InformeIccController } from "./informe-icc.controller";
import { InformeIccService } from "./informe-icc.service";
import { RiegoModule } from "../riego/riego.module";

@Module({
  imports: [RiegoModule], // SimuladorRiegoService: al cargar o deshacer un informe, deja de recordar «sin riego real»
  controllers: [InformeIccController],
  // PrismaModule, AuthModule y DatosModule son @Global.
  providers: [InformeIccService],
  exports: [InformeIccService],
})
export class InformeIccModule {}
