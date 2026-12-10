import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { PrismaModule } from "./prisma/prisma.module";
import { DatosModule } from "./datos/datos.module";
import { CamposModule } from "./campos/campos.module";
import { PlanificacionModule } from "./planificacion/planificacion.module";
import { ProgramaDiarioModule } from "./programa-diario/programa-diario.module";
import { RiegoModule } from "./riego/riego.module";
import { InformeIccModule } from "./informe-icc/informe-icc.module";
import { FertilizacionModule } from "./fertilizacion/fertilizacion.module";
import { TurnosModule } from "./turnos/turnos.module";
import { ClimaModule } from "./clima/clima.module";
import { AuthModule } from "./auth/auth.module";
import { IntegracionesModule } from "./integraciones/integraciones.module";
import { CorreoModule } from "./correo/correo.service";
import { AuditoriaModule } from "./auditoria/auditoria.service";
import { UsuariosModule } from "./usuarios/usuarios.module";
import { ResumenModule } from "./resumen/resumen.module";
import { SaludModule } from "./salud/salud.module";

@Module({
  imports: [
    // Límite global por IP, holgado: 50 personas de una misma oficina salen
    // por una sola IP y la planificación guarda en automático. Las rutas de
    // login/recuperación tienen su propio límite estricto (auth.controller).
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: Number(process.env.RATE_LIMIT_POR_MINUTO ?? 3000) }]),
    PrismaModule, // Global
    DatosModule, // Global — fuente temporal (Excel) de Fase 1
    CorreoModule, // Global — SMTP
    AuditoriaModule, // Global — bitácora + interceptor de escrituras
    AuthModule, // Global — sesión exigida en todas las rutas de datos
    IntegracionesModule, // stubs — Fase 2
    UsuariosModule,
    CamposModule,
    PlanificacionModule,
    ProgramaDiarioModule,
    RiegoModule,
    InformeIccModule, // carga del informe .xls del ICC
    FertilizacionModule, // fertirriego: programa, orden del día, aplicaciones e importación del libro
    TurnosModule, // turnos del personal de riego (se guardan completos)
    ClimaModule,
    SaludModule, // GET /salud — monitoreo, sin sesión
    ResumenModule, // resumen ejecutivo (panel, correo, PDF) — por secciones
  ],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
