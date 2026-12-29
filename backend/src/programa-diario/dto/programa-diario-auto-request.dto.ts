import { ArrayMaxSize, ArrayMinSize, IsArray, IsOptional, Matches } from "class-validator";
import { TURNOS_BASE } from "../../contracts";
import { IsIsoDate, IsRecordOfHoras, IsRecordOfStringArrays } from "../../common/validators/dominio.validators";

/** Cuerpo del `POST /campos/:campoId/programa-diario/auto`. */
export class ProgramaDiarioAutoRequestDto {
  @IsIsoDate()
  fecha!: string;

  @IsRecordOfStringArrays()
  bloquesPorSector!: Record<string, string[]>;

  /** Horas de riego de cada bloque ese día (código → horas); sin ellas, una. */
  @IsOptional()
  @IsRecordOfHoras()
  horasPorBloque?: Record<string, number>;

  /** Horas de los turnos del día (las 24, en orden); sin ellas, desde `INICIO_DIA`. */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(TURNOS_BASE.length)
  @ArrayMaxSize(TURNOS_BASE.length)
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { each: true, message: "cada hora debe ser HH:MM" })
  horas?: string[];
}
