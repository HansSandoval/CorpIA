import { Module } from "@nestjs/common";
import { ProgramaDiarioController } from "./programa-diario.controller";
import { ProgramaDiarioService } from "./programa-diario.service";
import { ProgramaDiarioStore } from "./programa-diario.store";

@Module({
  controllers: [ProgramaDiarioController],
  providers: [ProgramaDiarioService, ProgramaDiarioStore],
})
export class ProgramaDiarioModule {}
