-- Carga manual del informe de riego del ICC (.xls). Solo agrega tablas: no toca
-- ninguna existente. Ver src/informe-icc/ y los comentarios del schema.

-- CreateTable
CREATE TABLE "icc_carga" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "campo_id" UUID NOT NULL,
    "nombre_archivo" VARCHAR(255) NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "tamano_bytes" INTEGER NOT NULL,
    "archivo" BYTEA NOT NULL,
    "filas" INTEGER NOT NULL,
    "eventos_nuevos" INTEGER NOT NULL,
    "eventos_repetidos" INTEGER NOT NULL,
    "primer_evento" TIMESTAMP(0),
    "ultimo_evento" TIMESTAMP(0),
    "usuario_id" UUID,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "icc_carga_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icc_evento" (
    "id" BIGSERIAL NOT NULL,
    "campo_id" UUID NOT NULL,
    "carga_id" UUID NOT NULL,
    "ts" TIMESTAMP(0),
    "texto" TEXT NOT NULL,
    "falla" VARCHAR(60) NOT NULL DEFAULT '',
    "fila" INTEGER NOT NULL,
    "hash" CHAR(64) NOT NULL,

    CONSTRAINT "icc_evento_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icc_ciclo" (
    "id" BIGSERIAL NOT NULL,
    "campo_id" UUID NOT NULL,
    "tipo" VARCHAR(20) NOT NULL,
    "programa" VARCHAR(160) NOT NULL,
    "bloque_id" UUID,
    "jornada" DATE,
    "inicio" TIMESTAMP(0),
    "fin" TIMESTAMP(0),
    "fila_inicio" INTEGER,
    "fila_fin" INTEGER,
    "restante_inicio_seg" INTEGER,
    "restante_fin_seg" INTEGER,
    "cierre" VARCHAR(12) NOT NULL,
    "reanuncios" INTEGER NOT NULL DEFAULT 0,
    "caudal_m3h" DECIMAL(8,2),
    "flujo_esperado_m3h" DECIMAL(8,2),
    "horas_contador" DECIMAL(7,3),
    "horas_reloj" DECIMAL(7,3),
    "observaciones" TEXT,

    CONSTRAINT "icc_ciclo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "icc_riego_dia" (
    "bloque_id" UUID NOT NULL,
    "fecha" DATE NOT NULL,
    "n_ciclos" INTEGER NOT NULL,
    "horas_contador" DECIMAL(6,2),
    "horas_reloj" DECIMAL(6,2),
    "horas_programadas_icc" DECIMAL(6,2),
    "pendiente_seg" INTEGER,
    "cortes" INTEGER NOT NULL DEFAULT 0,
    "sin_cierre" BOOLEAN NOT NULL DEFAULT false,
    "caudal_m3h" DECIMAL(8,2),
    "flujo_esperado_m3h" DECIMAL(8,2),
    "desv_caudal_pct" DECIMAL(7,1),
    "inicio" TIMESTAMP(0),
    "fin" TIMESTAMP(0),
    "observaciones" TEXT,
    "horas_previas" DECIMAL(5,2),
    "fuente_previa" "fuente_dato",
    "largo_previo" BOOLEAN,

    CONSTRAINT "icc_riego_dia_pkey" PRIMARY KEY ("bloque_id","fecha")
);

-- CreateIndex
CREATE INDEX "icc_carga_campo_id_creado_en_idx" ON "icc_carga"("campo_id", "creado_en");

-- CreateIndex
CREATE UNIQUE INDEX "icc_carga_campo_id_sha256_key" ON "icc_carga"("campo_id", "sha256");

-- CreateIndex
CREATE INDEX "icc_evento_campo_id_ts_idx" ON "icc_evento"("campo_id", "ts");

-- CreateIndex
CREATE INDEX "icc_evento_carga_id_idx" ON "icc_evento"("carga_id");

-- CreateIndex
CREATE UNIQUE INDEX "icc_evento_campo_id_hash_key" ON "icc_evento"("campo_id", "hash");

-- CreateIndex
CREATE INDEX "icc_ciclo_campo_id_jornada_idx" ON "icc_ciclo"("campo_id", "jornada");

-- CreateIndex
CREATE INDEX "icc_ciclo_bloque_id_jornada_idx" ON "icc_ciclo"("bloque_id", "jornada");

-- CreateIndex
CREATE INDEX "icc_riego_dia_fecha_idx" ON "icc_riego_dia"("fecha");

-- AddForeignKey
ALTER TABLE "icc_carga" ADD CONSTRAINT "icc_carga_campo_id_fkey" FOREIGN KEY ("campo_id") REFERENCES "campos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icc_carga" ADD CONSTRAINT "icc_carga_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icc_evento" ADD CONSTRAINT "icc_evento_campo_id_fkey" FOREIGN KEY ("campo_id") REFERENCES "campos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icc_evento" ADD CONSTRAINT "icc_evento_carga_id_fkey" FOREIGN KEY ("carga_id") REFERENCES "icc_carga"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icc_ciclo" ADD CONSTRAINT "icc_ciclo_campo_id_fkey" FOREIGN KEY ("campo_id") REFERENCES "campos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icc_ciclo" ADD CONSTRAINT "icc_ciclo_bloque_id_fkey" FOREIGN KEY ("bloque_id") REFERENCES "bloques"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "icc_riego_dia" ADD CONSTRAINT "icc_riego_dia_bloque_id_fkey" FOREIGN KEY ("bloque_id") REFERENCES "bloques"("id") ON DELETE CASCADE ON UPDATE CASCADE;

