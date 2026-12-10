-- Turnos del personal de riego: una fila por campo con todo lo de turnos (JSON).
-- Solo agrega una tabla: no toca ninguna existente. Ver src/turnos/.

-- CreateTable
CREATE TABLE "turnos_campo" (
    "campo_id" UUID NOT NULL,
    "datos" JSONB NOT NULL,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL,
    "actualizado_por" UUID,

    CONSTRAINT "turnos_campo_pkey" PRIMARY KEY ("campo_id")
);

-- AddForeignKey
ALTER TABLE "turnos_campo" ADD CONSTRAINT "turnos_campo_campo_id_fkey" FOREIGN KEY ("campo_id") REFERENCES "campos"("id") ON DELETE CASCADE ON UPDATE CASCADE;
