import { Module } from "@nestjs/common";
import { FertilizacionController } from "./fertilizacion.controller";
import { FertilizacionService } from "./fertilizacion.service";

@Module({
  // PrismaModule, AuthModule y DatosModule son @Global.
  controllers: [FertilizacionController],
  providers: [FertilizacionService],
})
export class FertilizacionModule {}
