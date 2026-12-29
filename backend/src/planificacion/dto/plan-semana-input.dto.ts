import { Type } from "class-transformer";
import { IsIn, IsInt, IsObject, IsOptional, IsString, Max, MaxLength, Min, ValidateNested } from "class-validator";
import {
  IsIsoDate,
  Is7ArrayNullableNumberNoNegativo,
  IsRecordOf7NullableHoras,
  IsRecordOf7Origen,
  IsRecordOfAnotaciones,
  IsRecordOfDias,
  IsRecordOfNullableDiaIndex,
} from "../../common/validators/dominio.validators";
import type { AnotacionCelda, OrigenCelda } from "../../contracts";

/** Días de riego por semana de cada zona y bloque (modo "semanal"). */
export class RiegosSemanaDto {
  @IsInt()
  @Min(1)
  @Max(7)
  oriente!: number;

  @IsInt()
  @Min(1)
  @Max(7)
  poniente!: number;

  @IsInt()
  @Min(1)
  @Max(6)
  maxSecos!: number;

  @IsOptional()
  @IsRecordOfDias()
  bloques?: Record<string, number>;
}

export class ConfigAutoDto {
  @IsIn(["frecuencia", "historico", "semanal"])
  modo!: "frecuencia" | "historico" | "semanal";

  @IsInt()
  @Min(1)
  @Max(60)
  frecuenciaDias!: number;

  @IsOptional()
  @IsObject()
  @ValidateNested()
  @Type(() => RiegosSemanaDto)
  riegosSemana?: RiegosSemanaDto | null;
}

/** Cuerpo del `PUT /campos/:campoId/planificacion/semana`. */
export class PlanSemanaInputDto {
  @IsIsoDate()
  lunes!: string;

  @Is7ArrayNullableNumberNoNegativo()
  et0!: (number | null)[];

  @Is7ArrayNullableNumberNoNegativo()
  et0Real!: (number | null)[];

  @Is7ArrayNullableNumberNoNegativo()
  lluvia!: (number | null)[];

  @IsRecordOf7NullableHoras()
  horas!: Record<string, (number | null)[]>;

  @IsRecordOf7Origen()
  origen!: Record<string, (OrigenCelda | null)[]>;

  @IsRecordOfNullableDiaIndex()
  riegoLargoDia!: Record<string, number | null>;

  // `@ValidateNested()` solo no basta: si `config` viene ausente del body,
  // class-validator lo trata como "nada que validar" y lo deja pasar —
  // `@IsObject()` exige que exista y sea un objeto antes de bajar a validar
  // sus campos.
  @IsObject()
  @ValidateNested()
  @Type(() => ConfigAutoDto)
  config!: ConfigAutoDto;

  @IsRecordOfAnotaciones()
  anotaciones!: Record<string, AnotacionCelda>;

  @IsRecordOf7NullableHoras()
  horasDisponiblesPorSector!: Record<string, (number | null)[]>;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  siVersion?: string;
}

/** Query `?lunes=` de `GET .../planificacion/semana` y `GET .../riego/semana`. */
export class LunesQueryDto {
  @IsIsoDate()
  lunes!: string;
}
