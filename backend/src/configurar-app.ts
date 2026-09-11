import type { INestApplication } from "@nestjs/common";
import { ValidationPipe } from "@nestjs/common";
import { AllExceptionsFilter } from "./common/filters/all-exceptions.filter";

/**
 * Pipes/filtros/CORS globales — un solo lugar, para que `main.ts` (server
 * real) y los tests e2e (`Test.createTestingModule` + este mismo setup)
 * corran exactamente la misma configuración. Si diverge, los tests no
 * prueban nada real.
 */
export function configurarApp(app: INestApplication): INestApplication {
  app.setGlobalPrefix("");
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalPipes(
    new ValidationPipe({
      transform: true,
      whitelist: true,
      // Cuerpos con campos que no están en el DTO se rechazan (400) en vez de
      // aceptarse en silencio y descartar el resto.
      forbidNonWhitelisted: true,
      // `PlanSemanaInput.horas`, `ProgramaDiarioInput.turnos`, etc. son
      // objetos/arrays anidados sin decoradores propios en cada nivel — sin
      // esto, class-validator no baja a validarlos.
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.enableCors({
    origin: process.env.CORS_ORIGIN?.split(",") ?? "http://localhost:5173",
  });
  return app;
}
