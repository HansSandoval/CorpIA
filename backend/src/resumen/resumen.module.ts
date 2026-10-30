import { Module } from "@nestjs/common";
import { InformeIccModule } from "../informe-icc/informe-icc.module";
import { RiegoModule } from "../riego/riego.module";
import { ResumenController } from "./resumen.controller";
import { ResumenEjecutivoService } from "./resumen.service";
import { SECCIONES_RESUMEN, type ProveedorSeccion } from "./seccion";
import { SeccionClima, SeccionHeladas, SeccionRiego } from "./secciones/proveedores";

/**
 * Resumen ejecutivo (panel, correo y PDF). Para sumar un área nueva
 * (fertilización, sanidad…): crear su `ProveedorSeccion` y agregarlo a
 * `inject` y a la lista de abajo.
 */
@Module({
  imports: [RiegoModule, InformeIccModule],
  controllers: [ResumenController],
  providers: [
    SeccionRiego,
    SeccionClima,
    SeccionHeladas,
    {
      provide: SECCIONES_RESUMEN,
      useFactory: (...secciones: ProveedorSeccion[]) => secciones,
      inject: [SeccionRiego, SeccionHeladas, SeccionClima],
    },
    ResumenEjecutivoService,
  ],
})
export class ResumenModule {}
