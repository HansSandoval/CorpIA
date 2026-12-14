-- Historial de turnos: cada guardado deja aquí la versión anterior completa. Solo agrega una tabla:
-- no toca ninguna existente. Ver src/turnos/turnos.service.ts (guardar).

-- CreateTable
CREATE TABLE "turnos_campo_historial" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "campo_id" UUID NOT NULL,
    "datos" JSONB NOT NULL,
    "guardado_en" TIMESTAMPTZ(6) NOT NULL,
    "guardado_por" UUID,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "turnos_campo_historial_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "turnos_campo_historial_campo_id_guardado_en_idx" ON "turnos_campo_historial"("campo_id", "guardado_en");

-- AddForeignKey
ALTER TABLE "turnos_campo_historial" ADD CONSTRAINT "turnos_campo_historial_campo_id_fkey" FOREIGN KEY ("campo_id") REFERENCES "campos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

