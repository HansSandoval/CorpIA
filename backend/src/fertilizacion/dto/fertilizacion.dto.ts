import { Type } from "class-transformer";
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from "class-validator";
import { IsIsoDate } from "../../common/validators/dominio.validators";

/** Tope holgado: un día de la orden tiene ~50 bloques × pocos productos. */
const MAX_APLICACIONES = 500;
const MAX_LISTA = 200;
const CANTIDAD_MAX = 100_000;

export class AplicacionInputDto {
  @IsString()
  @MaxLength(64)
  bloqueId!: string;

  @IsString()
  @MaxLength(64)
  productoId!: string;

  @IsIsoDate()
  fecha!: string;

  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(CANTIDAD_MAX)
  dosis!: number;

  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(CANTIDAD_MAX)
  real!: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  aplicadorId!: string | null;
}

/** `PUT /campos/:campoId/fertilizacion/aplicaciones` — una o varias («agregar todo a la orden»). */
export class AplicacionesInputDto {
  @IsArray()
  @ArrayMaxSize(MAX_APLICACIONES)
  @ValidateNested({ each: true })
  @Type(() => AplicacionInputDto)
  aplicaciones!: AplicacionInputDto[];
}

/** `PUT /campos/:campoId/fertilizacion/programa` — una dosis del programa (null = sin dosis). */
export class ProgramaInputDto {
  @IsIn(["adulto", "clonal"])
  sector!: "adulto" | "clonal";

  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/)
  mes!: string;

  @IsString()
  @MaxLength(64)
  productoId!: string;

  @IsOptional()
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(0)
  @Max(CANTIDAD_MAX)
  dosis!: number | null;
}

export class AplicadorDto {
  @IsString()
  @MaxLength(64)
  id!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(80)
  nombre!: string;

  @IsBoolean()
  activo!: boolean;
}

export class ProductoDto {
  @IsString()
  @MaxLength(64)
  id!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(80)
  nombre!: string;

  @IsIn(["kg", "L"])
  unidad!: "kg" | "L";

  @IsIn(["kg/ha", "L/ha", "cc/ha"])
  unidadPrograma!: "kg/ha" | "L/ha" | "cc/ha";

  @IsOptional()
  @IsNumber()
  @Min(0.01)
  @Max(10)
  densidad!: number | null;

  @IsOptional()
  @IsNumber()
  @Min(0.1)
  @Max(1000)
  sacoKg!: number | null;

  @IsNumber()
  @Min(0.001)
  @Max(1000)
  paso!: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1000)
  topeKgHaMm!: number | null;

  @IsInt()
  @Min(1)
  @Max(31)
  riegos!: number;

  @IsBoolean()
  estanqueAparte!: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(1e9)
  precio!: number | null;

  @IsBoolean()
  activo!: boolean;
}

/**
 * `PUT /campos/:campoId/fertilizacion/ajustes` — UNA de las tres listas, completa:
 * `aplicadores`, `productos` o `cuentas` (bloque → cuenta contable, null = sin cuenta).
 */
export class AjustesInputDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_LISTA)
  @ValidateNested({ each: true })
  @Type(() => AplicadorDto)
  aplicadores?: AplicadorDto[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_LISTA)
  @ValidateNested({ each: true })
  @Type(() => ProductoDto)
  productos?: ProductoDto[];

  @IsOptional()
  @IsObject()
  cuentas?: Record<string, number | null>;
}
