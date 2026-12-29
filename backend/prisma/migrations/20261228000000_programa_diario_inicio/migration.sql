-- Hora en que parte el programa de un día y riegos por semana del plan automático.
-- Solo agrega dos columnas opcionales: lo ya guardado queda con NULL y se lee igual que antes
-- (programa_diario.inicio NULL = formato anterior, de las 17:00 del día antes a las 16:59).

-- AlterTable
ALTER TABLE "programa_diario" ADD COLUMN "inicio" VARCHAR(5);

-- AlterTable
ALTER TABLE "plan_semana" ADD COLUMN "riegos_semana" JSONB;
