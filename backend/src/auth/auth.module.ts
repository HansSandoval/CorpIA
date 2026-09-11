import { Module } from "@nestjs/common";

/**
 * Autenticación — estructura reservada para Fase 2.
 *
 * Plan: login por email/clave contra `usuarios`, emitir JWT con los `campo_id`
 * del usuario y sus roles (`usuarios_campos`), y un `JwtStrategy` +
 * `JwtAuthGuard` que el `CampoAccessGuard` usa para validar acceso por campo.
 * Roles: admin / jefe / operador.
 */
@Module({})
export class AuthModule {}
