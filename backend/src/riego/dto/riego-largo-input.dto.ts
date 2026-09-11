import { IsInt, IsOptional, IsString, Max, MaxLength, Min, ValidateIf } from "class-validator";
import { IsIsoDate } from "../../common/validators/dominio.validators";

/**
 * Patch parcial: clave ausente = no la toca, `null` explícito = la borra
 * (vuelve al calculado/default) — ver `PlanStore.guardarRiegoLargo`. Por eso
 * `proximo`/`frecuenciaDias` son opcionales Y nullable, no solo opcionales.
 */
export class RiegoLargoInputDto {
  @IsString()
  @MaxLength(64)
  bloqueId!: string;

  @ValidateIf((o: RiegoLargoInputDto) => o.proximo !== undefined && o.proximo !== null)
  @IsIsoDate()
  proximo?: string | null;

  @ValidateIf((o: RiegoLargoInputDto) => o.frecuenciaDias !== undefined && o.frecuenciaDias !== null)
  @IsInt()
  @Min(1)
  @Max(365)
  frecuenciaDias?: number | null;
}
