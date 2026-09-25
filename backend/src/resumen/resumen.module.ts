import { Module } from "@nestjs/common";
import { RiegoModule } from "../riego/riego.module";
import { ResumenController } from "./resumen.controller";
import { ResumenEjecutivoService } from "./resumen.service";
import { SECCIONES_RESUMEN, type ProveedorSeccion } from "./seccion";
import { SeccionClima, SeccionRiego } from "./secciones/proveedores";

/**
 * Resumen ejecutivo (panel, correo y PDF). Para sumar un área nueva
 * (fertilización, sanidad…): crear su `ProveedorSeccion` y agregarlo a
 * `inject` y a la lista de abajo.
 */
@Module({
  imports: [RiegoModule],
  controllers: [ResumenController],
  providers: [
    SeccionRiego,
    SeccionClima,
    {
      provide: SECCIONES_RESUMEN,
      useFactory: (...secciones: ProveedorSeccion[]) => secciones,
      inject: [SeccionRiego, SeccionClima],
    },
    ResumenEjecutivoService,
  ],
})
export class ResumenModule {}
