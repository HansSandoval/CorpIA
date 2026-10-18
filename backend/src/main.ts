import { NestFactory } from "@nestjs/core";
import { Logger } from "@nestjs/common";
import { AppModule } from "./app.module";
import { configurarApp } from "./configurar-app";
import { revisarEntorno } from "./lib/entorno";

async function bootstrap() {
  const log = new Logger("bootstrap");
  const { errores, avisos } = revisarEntorno();
  avisos.forEach((a) => log.warn(a));
  if (errores.length) {
    errores.forEach((e) => log.error(e));
    log.error("La API no arranca con esta configuración. Corrige el entorno y reinicia.");
    process.exit(1);
  }

  const app = configurarApp(await NestFactory.create(AppModule));
  // En un `docker stop` / redeploy: dejar de aceptar conexiones y cerrar Prisma ordenadamente
  // (sin esto, las transacciones en curso, p. ej. una carga del ICC, se cortan en seco).
  app.enableShutdownHooks();

  const port = Number(process.env.PORT ?? 3000);
  const servidor = await app.listen(port);
  // Mayor que el keep-alive del proxy (nginx 75 s): así el proxy nunca reutiliza una conexión que
  // Node ya cerró (daba 502 esporádicos). `headersTimeout` debe ser mayor que `keepAliveTimeout`.
  servidor.keepAliveTimeout = 80_000;
  servidor.headersTimeout = 85_000;
  log.log(`CorpIA API en http://localhost:${port}`);
}

void bootstrap();
