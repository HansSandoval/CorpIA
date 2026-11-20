-- Fertilización (fertirriego): productos, aplicadores, programa de la asesoría, datos de
-- fertilización por bloque y aplicaciones. Solo agrega tablas: no toca ninguna existente.
-- Ver src/fertilizacion/ y docs/FERTILIZACION-DISEÑO.md.

-- CreateTable
CREATE TABLE "fert_producto" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "campo_id" UUID NOT NULL,
    "nombre" VARCHAR(80) NOT NULL,
    "clave" VARCHAR(30),
    "unidad" VARCHAR(2) NOT NULL,
    "unidad_programa" VARCHAR(6) NOT NULL,
    "densidad" DECIMAL(6,3),
    "saco_kg" DECIMAL(6,2),
    "paso" DECIMAL(6,3) NOT NULL DEFAULT 1,
    "tope_kg_ha_mm" DECIMAL(6,3),
    "riegos" SMALLINT NOT NULL DEFAULT 1,
    "estanque_aparte" BOOLEAN NOT NULL DEFAULT false,
    "precio" DECIMAL(12,2),
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "orden" SMALLINT NOT NULL DEFAULT 0,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fert_producto_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fert_aplicador" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "campo_id" UUID NOT NULL,
    "nombre" VARCHAR(80) NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fert_aplicador_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "fert_programa" (
    "campo_id" UUID NOT NULL,
    "sector" VARCHAR(10) NOT NULL,
    "mes" DATE NOT NULL,
    "producto_id" UUID NOT NULL,
    "dosis" DECIMAL(10,3) NOT NULL,

    CONSTRAINT "fert_programa_pkey" PRIMARY KEY ("campo_id","sector","mes","producto_id")
);

-- CreateTable
CREATE TABLE "fert_bloque" (
    "bloque_id" UUID NOT NULL,
    "cuenta" INTEGER,
    "ha_libro" DECIMAL(6,2),
    "mm_libro" DECIMAL(6,3),
    "cuenta_hoja" INTEGER,

    CONSTRAINT "fert_bloque_pkey" PRIMARY KEY ("bloque_id")
);

-- CreateTable
CREATE TABLE "fert_aplicacion" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "campo_id" UUID NOT NULL,
    "bloque_id" UUID NOT NULL,
    "producto_id" UUID NOT NULL,
    "mes" DATE NOT NULL,
    "fecha" DATE,
    "dosis" DECIMAL(10,3),
    "cantidad_real" DECIMAL(10,3),
    "aplicador_id" UUID,
    "origen" VARCHAR(6) NOT NULL,
    "texto_libro" TEXT,
    "usuario_id" UUID,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "fert_aplicacion_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "fert_producto_campo_id_clave_key" ON "fert_producto"("campo_id", "clave");

-- CreateIndex
CREATE INDEX "fert_aplicador_campo_id_idx" ON "fert_aplicador"("campo_id");

-- CreateIndex
CREATE INDEX "fert_programa_producto_id_idx" ON "fert_programa"("producto_id");

-- CreateIndex
CREATE INDEX "fert_aplicacion_campo_id_mes_idx" ON "fert_aplicacion"("campo_id", "mes");

-- CreateIndex
CREATE INDEX "fert_aplicacion_bloque_id_fecha_idx" ON "fert_aplicacion"("bloque_id", "fecha");

-- CreateIndex
CREATE INDEX "fert_aplicacion_producto_id_idx" ON "fert_aplicacion"("producto_id");

-- CreateIndex
CREATE INDEX "fert_aplicacion_aplicador_id_idx" ON "fert_aplicacion"("aplicador_id");

-- CreateIndex
CREATE INDEX "fert_aplicacion_usuario_id_idx" ON "fert_aplicacion"("usuario_id");

-- AddForeignKey
ALTER TABLE "fert_producto" ADD CONSTRAINT "fert_producto_campo_id_fkey" FOREIGN KEY ("campo_id") REFERENCES "campos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fert_aplicador" ADD CONSTRAINT "fert_aplicador_campo_id_fkey" FOREIGN KEY ("campo_id") REFERENCES "campos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fert_programa" ADD CONSTRAINT "fert_programa_campo_id_fkey" FOREIGN KEY ("campo_id") REFERENCES "campos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fert_programa" ADD CONSTRAINT "fert_programa_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "fert_producto"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fert_bloque" ADD CONSTRAINT "fert_bloque_bloque_id_fkey" FOREIGN KEY ("bloque_id") REFERENCES "bloques"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fert_aplicacion" ADD CONSTRAINT "fert_aplicacion_campo_id_fkey" FOREIGN KEY ("campo_id") REFERENCES "campos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fert_aplicacion" ADD CONSTRAINT "fert_aplicacion_bloque_id_fkey" FOREIGN KEY ("bloque_id") REFERENCES "bloques"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fert_aplicacion" ADD CONSTRAINT "fert_aplicacion_producto_id_fkey" FOREIGN KEY ("producto_id") REFERENCES "fert_producto"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fert_aplicacion" ADD CONSTRAINT "fert_aplicacion_aplicador_id_fkey" FOREIGN KEY ("aplicador_id") REFERENCES "fert_aplicador"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "fert_aplicacion" ADD CONSTRAINT "fert_aplicacion_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Desde la app hay una sola aplicación por bloque, producto y día (el libro importado sí puede
-- traer dos registros iguales). Prisma no declara índices parciales: va aquí.
CREATE UNIQUE INDEX "fert_aplicacion_app_unica" ON "fert_aplicacion"("bloque_id", "producto_id", "fecha") WHERE "origen" = 'app';
