import { IsEmail, IsString, MaxLength, MinLength } from "class-validator";

export class LoginDto {
  @IsEmail({}, { message: "Correo no válido." })
  @MaxLength(200)
  email!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password!: string;
}

export class CambiarPasswordDto {
  @IsString()
  @MaxLength(128)
  actual!: string;

  @IsString()
  @MaxLength(128)
  nueva!: string;
}

export class OlvidePasswordDto {
  @IsEmail({}, { message: "Correo no válido." })
  @MaxLength(200)
  email!: string;
}

export class RestablecerPasswordDto {
  @IsString()
  @MinLength(20)
  @MaxLength(200)
  token!: string;

  @IsString()
  @MaxLength(128)
  nueva!: string;
}
