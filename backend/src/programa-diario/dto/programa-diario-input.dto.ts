import { Type } from "class-transformer";
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min, ValidateNested } from "class-validator";
import { TURNOS_BASE } from "../../contracts";
import { IsIsoDate } from "../../common/validators/dominio.validators";

const ORDEN_MAX = TURNOS_BASE.length - 1;
const SECTORES_MAX = 20; // holgado; hoy son 7 (`SECTORES` en contracts)
const BLOQUES_MAX_POR_TURNO = SECTORES_MAX; // a lo más 1 bloque por sector

export class ProgramaDiarioTurnoInputDto {
  @IsInt()
  @Min(0)
  @Max(ORDEN_MAX)
  orden!: number;

  /** Hora del turno, "HH:MM"; sin ella conserva la que ya tenía ese día. */
  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: "horaInicio debe ser HH:MM" })
  horaInicio?: string;

  @IsArray()
  @ArrayMaxSize(BLOQUES_MAX_POR_TURNO)
  @ArrayUnique()
  @IsString({ each: true })
  @MaxLength(64, { each: true })
  bloques!: string[];
}

/** Cuerpo del `PUT /campos/:campoId/programa-diario`. */
export class ProgramaDiarioInputDto {
  @IsIsoDate()
  fecha!: string;

  /** Hora en que parten los turnos; null = formato anterior (17:00 del día antes). */
  @IsOptional()
  @IsString()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { message: "inicio debe ser HH:MM" })
  inicio?: string | null;

  @IsArray()
  @ArrayMaxSize(TURNOS_BASE.length)
  @ArrayUnique((t: ProgramaDiarioTurnoInputDto) => t?.orden, { message: "Hay un turno repetido." })
  @ValidateNested({ each: true })
  @Type(() => ProgramaDiarioTurnoInputDto)
  turnos!: ProgramaDiarioTurnoInputDto[];

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  nota?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  siVersion?: string;
}

/** Cuerpo del `PUT /campos/:campoId/programa-diario/dias`. */
export class ProgramaDiasInputDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(7)
  @ValidateNested({ each: true })
  @Type(() => ProgramaDiarioInputDto)
  dias!: ProgramaDiarioInputDto[];
}

/** `GET /campos/:campoId/programa-diario?fecha=`. */
export class FechaQueryDto {
  @IsIsoDate()
  fecha!: string;
}
