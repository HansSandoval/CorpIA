import { Module } from "@nestjs/common";
import { PrismaModule } from "./prisma/prisma.module";
import { DatosModule } from "./datos/datos.module";
import { CamposModule } from "./campos/campos.module";
import { PlanificacionModule } from "./planificacion/planificacion.module";
import { ProgramaDiarioModule } from "./programa-diario/programa-diario.module";
import { RiegoModule } from "./riego/riego.module";
import { ClimaModule } from "./clima/clima.module";
import { AuthModule } from "./auth/auth.module";
import { IntegracionesModule } from "./integraciones/integraciones.module";

@Module({
  imports: [
    PrismaModule, // Global — hoy solo lo usa el seed
    DatosModule, // Global — fuente temporal (Excel) de Fase 1
    AuthModule, // Global — login/JWT/roles listos, no exigidos salvo AUTH_ENFORCE=true (ver su comentario)
    IntegracionesModule, // stubs — Fase 2
    CamposModule,
    PlanificacionModule,
    ProgramaDiarioModule,
    RiegoModule,
    ClimaModule,
  ],
})
export class AppModule {}
