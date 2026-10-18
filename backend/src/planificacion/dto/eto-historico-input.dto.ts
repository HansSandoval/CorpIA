import { Type } from "class-transformer";
import { ArrayMaxSize, IsArray, IsInt, IsNumber, IsOptional, Max, Min, ValidateIf, ValidateNested } from "class-validator";

const ETO_ANIO_DESDE = 2000;
const ETO_ANIO_HASTA = 2100;

export class EtoValorDto {
  @IsInt()
  @Min(1)
  @Max(12)
  mes!: number;

  @IsInt()
  @Min(ETO_ANIO_DESDE)
  @Max(ETO_ANIO_HASTA)
  anio!: number;

  /** `null` = sin dato ese mes/año (borra el override). */
  @ValidateIf((o: EtoValorDto) => o.eto !== null)
  @IsNumber()
  @Min(0)
  @Max(1000) // la columna es Decimal(6,2): más de 9.999,99 daba 500
  eto!: number | null;
}

export class EtoHistoricoInputDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(600)
  @ValidateNested({ each: true })
  @Type(() => EtoValorDto)
  valores?: EtoValorDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsInt({ each: true })
  @Min(ETO_ANIO_DESDE, { each: true })
  @Max(ETO_ANIO_HASTA, { each: true })
  aniosPromedio?: number[];
}
