import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from "class-validator";
import { ROLES, type RolUsuario } from "../contracts";

const CODIGO_CAMPO = /^[a-z0-9-]{1,80}$/;

export class UsuarioCrearDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  nombre!: string;

  @IsEmail({}, { message: "Correo no válido." })
  @MaxLength(200)
  email!: string;

  @IsIn(ROLES as RolUsuario[])
  rol!: RolUsuario;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @Matches(CODIGO_CAMPO, { each: true })
  camposAsignados?: string[];
}

export class UsuarioEditarDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  nombre?: string;

  @IsOptional()
  @IsEmail({}, { message: "Correo no válido." })
  @MaxLength(200)
  email?: string;

  @IsOptional()
  @IsIn(ROLES as RolUsuario[])
  rol?: RolUsuario;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @Matches(CODIGO_CAMPO, { each: true })
  camposAsignados?: string[];

  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}
