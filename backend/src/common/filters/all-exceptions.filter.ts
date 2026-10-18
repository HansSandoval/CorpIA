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

const MENSAJE_NO_DISPONIBLE = "El servicio no está disponible por un momento. Reintenta en unos segundos.";

const MENSAJES_CUERPO: Record<string, { status: number; error: string; message: string }> = {
  "entity.too.large": { status: 413, error: "Payload Too Large", message: "El cuerpo de la solicitud es demasiado grande." },
  "entity.parse.failed": { status: 400, error: "Bad Request", message: "El cuerpo de la solicitud no es JSON válido." },
  "encoding.unsupported": { status: 415, error: "Unsupported Media Type", message: "Codificación no soportada." },
  "charset.unsupported": { status: 415, error: "Unsupported Media Type", message: "Juego de caracteres no soportado." },
};

/** Mensajes de `JSON.parse` de V8 (Node 18-22). */
const ERROR_PARSER_JSON = /Unexpected (token|end of JSON|non-whitespace|string in JSON|number in JSON)|is not valid JSON|Bad (control|escaped) character|Expected .* in JSON/;

/** Error 4xx de body-parser (trae `type`, `status` y `expose`); null si no lo es. Mensaje propio, nunca el crudo. */
function errorDeCliente(e: unknown): { status: number; error: string; message: string } | null {
  if (typeof e !== "object" || e === null) return null;
  const x = e as { type?: unknown; status?: unknown; expose?: unknown };
  const status = typeof x.status === "number" ? x.status : NaN;
  if (x.expose !== true || !(status >= 400 && status < 500)) return null;
  return (
    (typeof x.type === "string" ? MENSAJES_CUERPO[x.type] : undefined) ?? {
      status,
      error: "Bad Request",
      message: "Solicitud inválida.",
    }
  );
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
      // Nest envuelve el error del parser de JSON en un 400 con el mensaje
      // crudo de V8 ("Unexpected end of JSON input", "…is not valid JSON"):
      // se reemplaza por uno propio.
      const delCuerpo =
        errorDeCliente(exception.cause) ??
        (exception.getStatus() === 400 && ERROR_PARSER_JSON.test(exception.message) ? MENSAJES_CUERPO["entity.parse.failed"] : null);
      if (delCuerpo) return { ...delCuerpo, logAsError: false };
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

    // Multer (subida de archivos) lanza MulterError fuera de HttpException cuando el formulario viene mal armado
    // (campo con otro nombre, demasiados archivos…): es culpa del cliente → 4xx, no 500.
    if (typeof exception === "object" && exception !== null && (exception as { name?: unknown }).name === "MulterError") {
      const code = String((exception as { code?: unknown }).code ?? "");
      return code === "LIMIT_FILE_SIZE"
        ? { status: 413, error: "Payload Too Large", message: "El archivo es demasiado grande.", logAsError: false }
        : { status: 400, error: "Bad Request", message: "El formulario de subida no es válido (se espera un solo archivo en el campo «archivo»).", logAsError: false };
    }

    // Prisma: nunca reenviar el mensaje crudo (trae SQL/columnas/rutas).
    if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      switch (exception.code) {
        case "P2002": // unique constraint
          return { status: 409, error: "Conflict", message: "El registro ya existe.", logAsError: false };
        case "P2025": // record not found (update/delete sobre algo que no existe)
          return { status: 404, error: "Not Found", message: "El registro no existe.", logAsError: false };
        // Base caída, reiniciándose o saturada: no es un error de programa, es indisponibilidad temporal → 503.
        case "P1001": // no alcanza el servidor
        case "P1002": // el servidor no respondió a tiempo
        case "P1008": // la operación excedió el tiempo
        case "P1017": // el servidor cerró la conexión
        case "P2024": // sin conexiones libres en el pool
          return { status: 503, error: "Service Unavailable", message: MENSAJE_NO_DISPONIBLE, logAsError: true };
        case "P2034": // choque de transacciones: reintentar resuelve
          return { status: 409, error: "Conflict", message: "Otra persona modificó lo mismo a la vez. Reintenta.", logAsError: false };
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
    if (exception instanceof Prisma.PrismaClientInitializationError) {
      return { status: 503, error: "Service Unavailable", message: MENSAJE_NO_DISPONIBLE, logAsError: true };
    }
    // statement_timeout / lock_timeout del rol de la API (ver ops/postgres/init/01-roles.sh): la base cortó una consulta lenta.
    if (exception instanceof Prisma.PrismaClientUnknownRequestError && /statement timeout|lock timeout|Can't reach database|Connection refused|terminating connection/i.test(exception.message)) {
      return { status: 503, error: "Service Unavailable", message: MENSAJE_NO_DISPONIBLE, logAsError: true };
    }
    if (
      exception instanceof Prisma.PrismaClientValidationError ||
      exception instanceof Prisma.PrismaClientUnknownRequestError
    ) {
      return { status: 500, error: "Internal Server Error", message: "Error de base de datos.", logAsError: true };
    }

    // Errores del lector del cuerpo (body-parser): cuerpo demasiado grande,
    // JSON mal formado, charset no soportado… Son culpa del cliente (4xx),
    // no del servidor: antes salían como 500.
    const cliente = errorDeCliente(exception);
    if (cliente) return { ...cliente, logAsError: false };

    // Cualquier otra cosa: 500 genérico, sin exponer el mensaje real.
    return { status: 500, error: "Internal Server Error", message: "Error interno.", logAsError: true };
  }
}
