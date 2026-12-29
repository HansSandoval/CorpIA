import { Type } from "class-transformer";
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsObject, IsOptional, IsString, Max, MaxLength, Min, ValidateIf, ValidateNested } from "class-validator";
import {
  IsAfterOrEqual,
  IsIsoDate,
  IsRecordOf7NullableHoras,
  IsRecordOf7Origen,
} from "../../common/validators/dominio.validators";
import { RiegosSemanaDto } from "./plan-semana-input.dto";

export class AutoPlanRequestDto {
  @IsIsoDate()
  lunes!: string;

  @IsIn(["frecuencia", "historico", "semanal"])
  modo!: "frecuencia" | "historico" | "semanal";

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(60)
  frecuenciaDias?: number;

  @ValidateIf((o: AutoPlanRequestDto) => o.modo === "semanal" || o.riegosSemana !== undefined)
  @IsObject()
  @ValidateNested()
  @Type(() => RiegosSemanaDto)
  riegosSemana?: RiegosSemanaDto;

  @IsOptional()
  @IsRecordOf7NullableHoras()
  horasPrevias?: Record<string, (number | null)[]>;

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
