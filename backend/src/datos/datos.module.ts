import { Global, Module } from "@nestjs/common";
import { FUENTE_DATOS } from "./fuente-datos";
import { FuentePostgres } from "./fuente-postgres";

/** Global: la fuente de datos de riego (Postgres). Los tests la reemplazan por `FuenteExcel`. */
@Global()
@Module({
  providers: [{ provide: FUENTE_DATOS, useClass: FuentePostgres }],
  exports: [FUENTE_DATOS],
})
export class DatosModule {}
