import { Transform } from "class-transformer";
import { ArrayMaxSize, ArrayMinSize, IsArray, IsEmail, IsOptional, MaxLength } from "class-validator";
import { IsIsoDate } from "../../common/validators/dominio.validators";

/** Máximo de destinatarios por envío (evita usar la app para envíos masivos). */
export const MAX_DESTINATARIOS = 10;

export class EnviarResumenDto {
  @IsArray()
  @ArrayMinSize(1, { message: "Indica al menos un destinatario." })
  @ArrayMaxSize(MAX_DESTINATARIOS, { message: `Máximo ${MAX_DESTINATARIOS} destinatarios por envío.` })
  @IsEmail({}, { each: true, message: "Hay un correo no válido en los destinatarios." })
  @MaxLength(200, { each: true })
  @Transform(({ value }) =>
    Array.isArray(value) ? [...new Set(value.map((v) => (typeof v === "string" ? v.trim().toLowerCase() : v)))] : value,
  )
  destinatarios!: string[];

  @IsOptional()
  @IsIsoDate()
  lunes?: string;
}
