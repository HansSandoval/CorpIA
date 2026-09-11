import { IsIsoDate, IsRecordOfStringArrays } from "../../common/validators/dominio.validators";

/** Cuerpo del `POST /campos/:campoId/programa-diario/auto`. */
export class ProgramaDiarioAutoRequestDto {
  @IsIsoDate()
  fecha!: string;

  @IsRecordOfStringArrays()
  bloquesPorSector!: Record<string, string[]>;
}
