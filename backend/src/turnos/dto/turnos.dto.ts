import { IsDateString } from "class-validator";

export class RangoTurnosQueryDto {
  @IsDateString({ strict: true })
  desde!: string;

  @IsDateString({ strict: true })
  hasta!: string;
}
