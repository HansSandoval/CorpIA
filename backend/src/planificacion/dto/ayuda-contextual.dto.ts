import { IsIn, IsInt, IsString, Max, MaxLength, Min } from "class-validator";

/**
 * `PUT .../planificacion/ayuda` recibe un array crudo (`AyudaContextual[]`,
 * sin envolver) — se valida con `ParseArrayPipe({ items: AyudaContextualDto })`
 * en el controller, no con el `ValidationPipe` global (que no valida arrays
 * de nivel superior sin envolverlos en un objeto, y envolverlos cambiaría el
 * contrato público).
 */
export class AyudaContextualDto {
  @IsIn(["ORIENTE", "PONIENTE"])
  zona!: "ORIENTE" | "PONIENTE";

  @IsInt()
  @Min(1)
  @Max(12)
  mes!: number;

  @IsString()
  @MaxLength(2000)
  texto!: string;
}
