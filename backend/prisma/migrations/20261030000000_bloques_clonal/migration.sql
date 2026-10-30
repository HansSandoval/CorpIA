-- Sector "Clonal": 4 bloques (Proyecto(B1)…Proyecto(B4)) que se planifican igual que el
-- resto pero NO son huerto de paltos: no tienen orientación (O/P) ni plantilla de
-- reposición mensual. Solo agrega: relaja una restricción y agrega filas nuevas.
--
-- Datos de la planilla del fundo (BLOQUE · SUP. · Q m³/h · LTS/SEG):
--   Bloque 1   7,57 ha  100,94 m³/h  28,04 L/s
--   Bloque 2   5,89 ha   78,52 m³/h  21,81 L/s
--   Bloque 3   6,22 ha   82,94 m³/h  23,04 L/s
--   Bloque 4   7,61 ha  101,48 m³/h  28,19 L/s
-- `precipitacion_sistema_mmh` no venía en la planilla: sale de Q ÷ (ha × 10), que da
-- 1,333 mm/h en los cuatro (misma fórmula con la que cuadran los demás bloques).
-- `horas_normales` queda sin dato: la planilla no lo trae.
ALTER TABLE "bloques" ALTER COLUMN "orientacion" DROP NOT NULL;

INSERT INTO "bloques" ("campo_id", "codigo", "sector", "orientacion", "superficie_ha", "precipitacion_sistema_mmh", "caudal_lts_seg", "riego_largo_activo")
SELECT c."id", v."codigo", 'Clonal', NULL, v."ha", 1.333, v."ls", false
FROM "campos" c
CROSS JOIN (VALUES
  ('Proyecto(B1)', 7.57, 28.04),
  ('Proyecto(B2)', 5.89, 21.81),
  ('Proyecto(B3)', 6.22, 23.04),
  ('Proyecto(B4)', 7.61, 28.19)
) AS v("codigo", "ha", "ls")
WHERE c."codigo" = 'la-redonda'
ON CONFLICT ("campo_id", "codigo") DO NOTHING;
