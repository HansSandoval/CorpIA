-- Roles globales (admin / general / admin_campo / auditor), seguridad de
-- cuentas, recuperación de clave y bitácora de auditoría.
--
-- El rol antes vivía por campo en `usuarios_campos.rol` (admin/jefe/operador).
-- Mapeo a rol global, tomando el de mayor privilegio que tuviera el usuario:
--   admin -> admin · operador -> admin_campo (edita su campo) · jefe -> auditor (solo lectura)

-- 1) Nuevo enum y columna de rol en usuarios
CREATE TYPE "rol_usuario_new" AS ENUM ('admin', 'general', 'admin_campo', 'auditor');

ALTER TABLE "usuarios"
  ADD COLUMN "rol" "rol_usuario_new" NOT NULL DEFAULT 'auditor',
  ADD COLUMN "debe_cambiar_password" BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN "password_actualizada_en" TIMESTAMPTZ(6),
  ADD COLUMN "intentos_fallidos" SMALLINT NOT NULL DEFAULT 0,
  ADD COLUMN "bloqueado_hasta" TIMESTAMPTZ(6),
  ADD COLUMN "token_version" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "ultimo_acceso" TIMESTAMPTZ(6),
  ADD COLUMN "creado_por_id" UUID,
  ADD COLUMN "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  ALTER COLUMN "nombre" SET DATA TYPE VARCHAR(120),
  ALTER COLUMN "email" SET DATA TYPE VARCHAR(200);

UPDATE "usuarios" u SET "rol" = sub.rol::"rol_usuario_new"
FROM (
  SELECT "usuario_id",
         CASE MAX(CASE "rol"::text WHEN 'admin' THEN 3 WHEN 'operador' THEN 2 ELSE 1 END)
           WHEN 3 THEN 'admin' WHEN 2 THEN 'admin_campo' ELSE 'auditor' END AS rol
  FROM "usuarios_campos" GROUP BY "usuario_id"
) sub
WHERE sub."usuario_id" = u."id";

-- Los usuarios que ya existían eligieron su propia clave: no se les obliga a cambiarla.
UPDATE "usuarios" SET "debe_cambiar_password" = false, "password_actualizada_en" = "creado_en";
UPDATE "usuarios" SET "email" = lower(trim("email"));

-- 2) usuarios_campos pasa a ser "campos que un admin_campo puede editar"
ALTER TABLE "usuarios_campos" DROP COLUMN "rol",
  ADD COLUMN "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP;

DROP TYPE "rol_usuario";
ALTER TYPE "rol_usuario_new" RENAME TO "rol_usuario";

-- 3) Integridad a nivel de base (no solo en la app)
ALTER TABLE "usuarios"
  ADD CONSTRAINT "usuarios_email_minusculas_chk" CHECK ("email" = lower("email")),
  ADD CONSTRAINT "usuarios_nombre_no_vacio_chk" CHECK (length(trim("nombre")) > 0),
  ADD CONSTRAINT "usuarios_intentos_chk" CHECK ("intentos_fallidos" >= 0);
ALTER TABLE "usuarios" ADD CONSTRAINT "usuarios_creado_por_id_fkey"
  FOREIGN KEY ("creado_por_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "usuarios_rol_activo_idx" ON "usuarios"("rol", "activo");

-- 4) Recuperación de clave
CREATE TABLE "tokens_recuperacion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "usuario_id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "expira_en" TIMESTAMPTZ(6) NOT NULL,
    "usado_en" TIMESTAMPTZ(6),
    "ip" VARCHAR(64),
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "tokens_recuperacion_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "tokens_recuperacion_token_hash_key" ON "tokens_recuperacion"("token_hash");
CREATE INDEX "tokens_recuperacion_usuario_id_creado_en_idx" ON "tokens_recuperacion"("usuario_id", "creado_en");
ALTER TABLE "tokens_recuperacion" ADD CONSTRAINT "tokens_recuperacion_usuario_id_fkey"
  FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- 5) Bitácora de auditoría (solo inserción)
CREATE TABLE "auditoria" (
    "id" BIGSERIAL NOT NULL,
    "usuario_id" UUID,
    "accion" VARCHAR(60) NOT NULL,
    "campo" VARCHAR(80),
    "detalle" JSONB,
    "ip" VARCHAR(64),
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "auditoria_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "auditoria_creado_en_idx" ON "auditoria"("creado_en");
CREATE INDEX "auditoria_usuario_id_creado_en_idx" ON "auditoria"("usuario_id", "creado_en");
ALTER TABLE "auditoria" ADD CONSTRAINT "auditoria_usuario_id_fkey"
  FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- 6) El historial de riego es irreversible: borrar un bloque NO debe borrarlo.
ALTER TABLE "registro_riego" DROP CONSTRAINT "registro_riego_bloque_id_fkey";
ALTER TABLE "registro_riego" ADD CONSTRAINT "registro_riego_bloque_id_fkey"
  FOREIGN KEY ("bloque_id") REFERENCES "bloques"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "riego_eventos" DROP CONSTRAINT "riego_eventos_bloque_id_fkey";
ALTER TABLE "riego_eventos" ADD CONSTRAINT "riego_eventos_bloque_id_fkey"
  FOREIGN KEY ("bloque_id") REFERENCES "bloques"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- 7) Índices redundantes: el UNIQUE de la misma(s) columna(s) ya indexa.
DROP INDEX IF EXISTS "registro_riego_bloque_id_fecha_idx";
DROP INDEX IF EXISTS "clima_diario_campo_id_fecha_idx";
DROP INDEX IF EXISTS "plan_semana_campo_id_lunes_idx";
