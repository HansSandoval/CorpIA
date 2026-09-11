import { NestFactory } from "@nestjs/core";
import { Logger } from "@nestjs/common";
import { AppModule } from "./app.module";
import { configurarApp } from "./configurar-app";

async function bootstrap() {
  const app = configurarApp(await NestFactory.create(AppModule));

  const port = Number(process.env.PORT ?? 3000);
  await app.listen(port);
  new Logger("bootstrap").log(`CorpIA API en http://localhost:${port}`);
}

void bootstrap();
