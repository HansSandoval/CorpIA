import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from "@nestjs/common";
import type { Request, Response } from "express";
import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";

/**
 * Filtro global de errores — toda respuesta de error sale con esta misma
 * forma, y nunca con SQL, rutas de archivo, stack traces ni secretos
 * (`JWT_SECRET`, `ENCRYPTION_KEY`, `passwordHash`, `DATABASE_URL`) — eso
 * queda solo en el log del servidor, junto al `requestId` para poder
 * correlacionar.
 */
interface RespuestaError {
  statusCode: number;
  error: string;
  message: string | string[];
  requestId: string;
  timestamp: string;
  path: string;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly log = new Logger("ExceptionFilter");

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();
    const requestId = (req.headers["x-request-id"] as string | undefined) ?? randomUUID();

    const { status, error, message, logAsError } = this.traducir(exception);

    const cuerpo: RespuestaError = {
      statusCode: status,
      error,
      message,
      requestId,
      timestamp: new Date().toISOString(),
      path: req.originalUrl ?? req.url,
    };

    const contexto = `${requestId} ${req.method} ${cuerpo.path} -> ${status}`;
    if (logAsError) {
      const stack = exception instanceof Error ? exception.stack : undefined;
      this.log.error(contexto, stack);
    } else {
      this.log.warn(contexto);
    }

    res.status(status).json(cuerpo);
  }

  private traducir(exception: unknown): {
    status: number;
    error: string;
    message: string | string[];
    logAsError: boolean;
  } {
    // HttpException (incluye lo que arma ValidationPipe en 400, y los
    // NotFoundException/ConflictException/etc. que lanzan los servicios).
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const respuesta = exception.getResponse();
      // Las excepciones propias de Nest (BadRequestException, etc.) ya traen
      // `error` en texto legible ("Bad Request") en su respuesta por
      // defecto — se usa esa si está. `HttpStatus[status]` da la clave del
      // enum (p.ej. "BAD_REQUEST"), no el texto; solo sirve de respaldo.
      const cuerpo = typeof respuesta === "object" && respuesta !== null ? (respuesta as Record<string, unknown>) : {};
      const message =
        typeof respuesta === "string" ? respuesta : ((cuerpo.message as string | string[] | undefined) ?? exception.message);
      const error = typeof cuerpo.error === "string" ? cuerpo.error : (HttpStatus[status] ?? "Error");
      return { status, error, message, logAsError: status >= 500 };
    }

    // Prisma: nunca reenviar el mensaje crudo (trae SQL/columnas/rutas).
    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      switch (exception.code) {
        case "P2002": // unique constraint
          return { status: 409, error: "Conflict", message: "El registro ya existe.", logAsError: false };
        case "P2025": // record not found (update/delete sobre algo que no existe)
          return { status: 404, error: "Not Found", message: "El registro no existe.", logAsError: false };
        case "P2003": // FK inválida
          return { status: 400, error: "Bad Request", message: "Referencia inválida.", logAsError: false };
        default:
          return {
            status: 500,
            error: "Internal Server Error",
            message: "Error de base de datos.",
            logAsError: true,
          };
      }
    }
    if (
      exception instanceof Prisma.PrismaClientValidationError ||
      exception instanceof Prisma.PrismaClientInitializationError ||
      exception instanceof Prisma.PrismaClientUnknownRequestError
    ) {
      return { status: 500, error: "Internal Server Error", message: "Error de base de datos.", logAsError: true };
    }

    // Cualquier otra cosa: 500 genérico, sin exponer el mensaje real.
    return { status: 500, error: "Internal Server Error", message: "Error interno.", logAsError: true };
  }
}
