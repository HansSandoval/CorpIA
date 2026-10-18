-- Índices para claves foráneas que no tenían uno propio: sin ellos, borrar un bloque o
-- un usuario recorría la tabla completa que lo referencia. Solo agrega índices.
CREATE INDEX IF NOT EXISTS "bloques_plantilla_riego_id_idx" ON "bloques"("plantilla_riego_id");
CREATE INDEX IF NOT EXISTS "registro_riego_usuario_id_idx" ON "registro_riego"("usuario_id");
CREATE INDEX IF NOT EXISTS "icc_carga_usuario_id_idx" ON "icc_carga"("usuario_id");
CREATE INDEX IF NOT EXISTS "programa_diario_bloque_bloque_id_idx" ON "programa_diario_bloque"("bloque_id");
