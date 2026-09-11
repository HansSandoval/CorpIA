import { ArrayMaxSize, IsArray, IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from "class-validator";
import {
  IsAfterOrEqual,
  IsIsoDate,
  IsRecordOf7NullableHoras,
  IsRecordOf7Origen,
} from "../../common/validators/dominio.validators";

export class AutoPlanRequestDto {
  @IsIsoDate()
  lunes!: string;

  @IsIn(["frecuencia", "historico"])
  modo!: "frecuencia" | "historico";

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(60)
  frecuenciaDias?: number;

  @IsOptional()
  @IsIsoDate()
  desde?: string;

  @IsOptional()
  @IsIsoDate()
  @IsAfterOrEqual("desde")
  hasta?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(1000)
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  bloques?: string[];

  @IsOptional()
  @IsRecordOf7NullableHoras()
  horasActuales?: Record<string, (number | null)[]>;

  @IsOptional()
  @IsRecordOf7Origen()
  origenActual?: Record<string, ("auto" | "manual" | null)[]>;
}
