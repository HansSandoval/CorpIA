import { Type } from "class-transformer";
import { IsInt, IsOptional, Matches, Max, Min } from "class-validator";
import { IsAfterOrEqual, IsIsoDate } from "../validators/dominio.validators";

const ANIO_MIN = 2000;
const ANIO_MAX = 2100;

/** `?desde&hasta` — ambos opcionales; si vienen los dos, `hasta >= desde`. */
export class RangoFechasQueryDto {
  @IsOptional()
  @IsIsoDate()
  desde?: string;

  @IsOptional()
  @IsIsoDate()
  @IsAfterOrEqual("desde")
  hasta?: string;
}

/** `?anio=` opcional, en un rango razonable. */
export class AnioQueryDto {
  @IsOptional()
  @IsInt()
  @Min(ANIO_MIN)
  @Max(ANIO_MAX)
  @Type(() => Number)
  anio?: number;
}

/** `?mes=` como `YYYY-MM` opcional (resumen mensual). */
export class MesAnioQueryDto {
  @IsOptional()
  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: "mes debe tener forma YYYY-MM" })
  mes?: string;
}

/** `?mes=` como número 1-12, opcional (ayuda contextual). */
export class MesNumQueryDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  @Type(() => Number)
  mes?: number;
}

/** `?semanas=&lunes=` de la tendencia de cumplimiento (1-13 semanas). */
export class TendenciaQueryDto {
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(13)
  @Type(() => Number)
  semanas?: number;

  @IsOptional()
  @IsIsoDate()
  lunes?: string;
}

/** `?lunes=` opcional (semana del resumen ejecutivo). */
export class LunesOpcionalQueryDto {
  @IsOptional()
  @IsIsoDate()
  lunes?: string;
}
