import { ArrayMaxSize, ArrayMinSize, IsArray, IsOptional, Matches } from "class-validator";
import { TURNOS_BASE } from "../../contracts";
import { IsIsoDate, IsRecordOfStringArrays } from "../../common/validators/dominio.validators";

/** Cuerpo del `POST /campos/:campoId/programa-diario/auto`. */
export class ProgramaDiarioAutoRequestDto {
  @IsIsoDate()
  fecha!: string;

  @IsRecordOfStringArrays()
  bloquesPorSector!: Record<string, string[]>;

  /** Horas de los turnos del día (las 24, en orden); sin ellas, las de `TURNOS_BASE`. */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(TURNOS_BASE.length)
  @ArrayMaxSize(TURNOS_BASE.length)
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { each: true, message: "cada hora debe ser HH:MM" })
  horas?: string[];
}
