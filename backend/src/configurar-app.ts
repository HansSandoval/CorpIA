import type { INestApplication } from "@nestjs/common";
import { ValidationPipe } from "@nestjs/common";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { json, type NextFunction, type Request, type Response } from "express";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import { AllExceptionsFilter } from "./common/filters/all-exceptions.filter";
import { EntradaSeguraPipe } from "./seguridad/entrada-segura.pipe";

/** Header que el frontend manda en toda escritura. Un formulario o `<img>` de otro sitio no puede ponerlo (CSRF). */
export const HEADER_CSRF = "x-corpia";

/**
 * Pipes/filtros/CORS/seguridad globales — un solo lugar, para que `main.ts`
 * (server real) y los tests e2e corran exactamente la misma configuración.
 */
export function configurarApp(app: INestApplication): INestApplication {
  const express = app as NestExpressApplication;
  // Detrás de nginx (Docker) la IP real viene en X-Forwarded-For: sin esto el
  // límite por IP y la auditoría verían siempre la IP del proxy.
  if (process.env.TRUST_PROXY) express.set("trust proxy", Number(process.env.TRUST_PROXY) || process.env.TRUST_PROXY);
  express.disable("x-powered-by");
  // Turnos se guarda completo (personas, reglas, lo puesto a mano y el historial) y pasa de los
  // 100 KB por defecto: solo esa ruta acepta hasta 1 MB; el resto sigue con el límite de siempre.
  // (Envuelto con otro nombre: si la capa se llama «jsonParser», Nest cree que ya hay parser global y no pone el suyo.)
  const jsonTurnos = json({ limit: "1mb" });
  express.use(/^\/campos\/[^/]+\/turnos\/?$/, function parserTurnos(req: Request, res: Response, next: NextFunction) {
    jsonTurnos(req, res, next);
  });

  app.use(helmet());
  app.use(cookieParser());
  app.use((req: Request, res: Response, next: NextFunction) => {
    const escritura = !["GET", "HEAD", "OPTIONS"].includes(req.method);
    if (escritura && req.headers[HEADER_CSRF] !== "1") {
      res.status(403).json({ statusCode: 403, error: "Forbidden", message: "Solicitud rechazada (falta el header de la aplicación)." });
      return;
    }
    next();
  });

  app.setGlobalPrefix("");
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalPipes(
    new EntradaSeguraPipe(), // antes de validar: NUL / Unicode roto / anidamiento extremo → 400 (antes 500)
    new ValidationPipe({
      transform: true,
      whitelist: true,
      // Cuerpos con campos que no están en el DTO se rechazan (400).
      forbidNonWhitelisted: true,
      transformOptions: { enableImplicitConversion: true },
    }),
  );
  app.enableCors({
    origin: process.env.CORS_ORIGIN?.split(",") ?? "http://localhost:5173",
    credentials: true, // la sesión viaja en cookie
    allowedHeaders: ["Content-Type", "Accept", HEADER_CSRF, "Authorization"],
  });
  return app;
}
