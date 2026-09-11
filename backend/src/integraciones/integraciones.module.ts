import { Module } from "@nestjs/common";
import { WiseconnService } from "./wiseconn/wiseconn.service";
import { IccProService } from "./icc-pro/icc-pro.service";

/**
 * Integraciones externas. En Fase 1 los servicios existen pero lanzan
 * `NotImplemented`; los jobs programados (`@nestjs/schedule`) se agregan en
 * Fase 2 y arrancan deshabilitados.
 */
@Module({
  providers: [WiseconnService, IccProService],
  exports: [WiseconnService, IccProService],
})
export class IntegracionesModule {}
