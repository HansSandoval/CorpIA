-- Todo lo que la app lee sale de Postgres (antes: de seed-data.json en memoria).
-- Faltaban tres atributos del bloque y dos de las plantillas.

-- Bloques: sector y orientación salen del código (6001P -> 600 / P); las horas
-- normales las completa el seed desde el Excel.
ALTER TABLE "bloques"
  ADD COLUMN "sector" VARCHAR(10),
  ADD COLUMN "orientacion" CHAR(1),
  ADD COLUMN "horas_normales" DECIMAL(4,2);
UPDATE "bloques" SET "sector" = substring("codigo" from 1 for 3), "orientacion" = upper(right(trim("codigo"), 1));
ALTER TABLE "bloques"
  ALTER COLUMN "sector" SET NOT NULL,
  ALTER COLUMN "orientacion" SET NOT NULL,
  ADD CONSTRAINT "bloques_orientacion_chk" CHECK ("orientacion" IN ('O', 'P')),
  ADD CONSTRAINT "bloques_horas_normales_chk" CHECK ("horas_normales" IS NULL OR "horas_normales" > 0);

-- Plantillas: clave de zona (la app elige la plantilla por ORIENTE/PONIENTE).
ALTER TABLE "plantillas_riego" ADD COLUMN "clave" VARCHAR(20);
UPDATE "plantillas_riego" SET "clave" = CASE
  WHEN upper("nombre") LIKE '%ORIENTE%' THEN 'ORIENTE'
  WHEN upper("nombre") LIKE '%PONIENTE%' THEN 'PONIENTE'
  WHEN upper("nombre") LIKE '%CENTRO%' THEN 'CENTRO' END;
CREATE UNIQUE INDEX "plantillas_riego_campo_id_clave_key" ON "plantillas_riego"("campo_id", "clave");

ALTER TABLE "plantilla_riego_meses" ADD COLUMN "riegos_largos" TEXT;
