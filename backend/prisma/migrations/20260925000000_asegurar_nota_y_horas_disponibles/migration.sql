-- Idempotente: bases creadas antes de que el init incluyera estas columnas no
-- las tienen, y el código las necesita para no perder la nota del programa
-- diario ni las horas de turno por sector. En bases que ya las tienen no hace nada.
ALTER TABLE "programa_diario" ADD COLUMN IF NOT EXISTS "nota" TEXT;
ALTER TABLE "plan_semana" ADD COLUMN IF NOT EXISTS "horas_disponibles_por_sector" JSONB;
