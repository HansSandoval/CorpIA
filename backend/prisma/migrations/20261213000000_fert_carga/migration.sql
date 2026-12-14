-- Guarda cada libro de fertilización importado, con el archivo original. Solo agrega una tabla:
-- no toca ninguna existente. Ver src/fertilizacion/fertilizacion.service.ts (importarLibro).

-- CreateTable
CREATE TABLE "fert_carga" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "campo_id" UUID NOT NULL,
    "nombre_archivo" VARCHAR(255) NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "tamano_bytes" INTEGER NOT NULL,
    "archivo" BYTEA NOT NULL,
    "anio_inicio" SMALLINT NOT NULL,
    "aplicaciones" INTEGER NOT NULL,
    "reemplazadas" INTEGER NOT NULL,
    "usuario_id" UUID,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fert_carga_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "fert_carga_campo_id_creado_en_idx" ON "fert_carga"("campo_id", "creado_en");

-- CreateIndex
CREATE INDEX "fert_carga_usuario_id_idx" ON "fert_carga"("usuario_id");

-- CreateIndex
CREATE UNIQUE INDEX "fert_carga_campo_id_sha256_key" ON "fert_carga"("campo_id", "sha256");

-- AddForeignKey
ALTER TABLE "fert_carga" ADD CONSTRAINT "fert_carga_campo_id_fkey" FOREIGN KEY ("campo_id") REFERENCES "campos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fert_carga" ADD CONSTRAINT "fert_carga_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

