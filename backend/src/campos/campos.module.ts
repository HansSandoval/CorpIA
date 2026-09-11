import { Module } from "@nestjs/common";
import { CamposController } from "./campos.controller";
import { CamposService } from "./campos.service";
import { CamposRepository } from "./campos.repository";

@Module({
  controllers: [CamposController],
  providers: [CamposService, CamposRepository],
  exports: [CamposService],
})
export class CamposModule {}
