-- CreateEnum
CREATE TYPE "rol_usuario" AS ENUM ('admin', 'jefe', 'operador');

-- CreateEnum
CREATE TYPE "proveedor_integracion" AS ENUM ('wiseconn', 'icc_pro');

-- CreateEnum
CREATE TYPE "fuente_dato" AS ENUM ('manual', 'wiseconn', 'icc_pro');

-- CreateTable
CREATE TABLE "campos" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "codigo" TEXT NOT NULL,
    "nombre" TEXT NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "campos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "usuarios" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "nombre" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "usuarios_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "usuarios_campos" (
    "usuario_id" UUID NOT NULL,
    "campo_id" UUID NOT NULL,
    "rol" "rol_usuario" NOT NULL DEFAULT 'operador',

    CONSTRAINT "usuarios_campos_pkey" PRIMARY KEY ("usuario_id","campo_id")
);

-- CreateTable
CREATE TABLE "integraciones_campo" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "campo_id" UUID NOT NULL,
    "proveedor" "proveedor_integracion" NOT NULL,
    "credenciales_cifradas" BYTEA NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "ultima_sincronizacion" TIMESTAMPTZ(6),
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "integraciones_campo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plantillas_riego" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "campo_id" UUID NOT NULL,
    "nombre" TEXT NOT NULL,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "plantillas_riego_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plantilla_riego_meses" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "plantilla_id" UUID NOT NULL,
    "mes" SMALLINT NOT NULL,
    "estado_fenologico" TEXT NOT NULL,
    "pct_reposicion" DECIMAL(5,4) NOT NULL,
    "mm_riego_base" DECIMAL(6,2) NOT NULL,
    "observaciones" TEXT,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "plantilla_riego_meses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bloques" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "campo_id" UUID NOT NULL,
    "plantilla_riego_id" UUID,
    "codigo" TEXT NOT NULL,
    "especie" TEXT,
    "variedad" TEXT,
    "anio_plantacion" SMALLINT,
    "superficie_ha" DECIMAL(6,2),
    "distancia_hilera_m" DECIMAL(4,2),
    "distancia_sobre_hilera_m" DECIMAL(4,2),
    "caudal_emisor_lh" DECIMAL(5,2),
    "precipitacion_sistema_mmh" DECIMAL(6,3),
    "caudal_lts_seg" DECIMAL(7,3),
    "riego_largo_activo" BOOLEAN NOT NULL DEFAULT false,
    "riego_largo_frecuencia_dias" SMALLINT,
    "riego_largo_factor_duracion" DECIMAL(3,1) DEFAULT 2.0,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bloques_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "riego_largo_override" (
    "campo_id" UUID NOT NULL,
    "bloque_id" UUID NOT NULL,
    "proximo" DATE,
    "frecuencia_dias" INTEGER,

    CONSTRAINT "riego_largo_override_pkey" PRIMARY KEY ("campo_id","bloque_id")
);

-- CreateTable
CREATE TABLE "programa_diario" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "campo_id" UUID NOT NULL,
    "fecha" DATE NOT NULL,
    "nota" TEXT,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "programa_diario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "programa_diario_turno" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "programa_id" UUID NOT NULL,
    "orden" SMALLINT NOT NULL,
    "hora_inicio" VARCHAR(5) NOT NULL,

    CONSTRAINT "programa_diario_turno_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "programa_diario_bloque" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "turno_id" UUID NOT NULL,
    "bloque_id" UUID NOT NULL,

    CONSTRAINT "programa_diario_bloque_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "registro_riego" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "bloque_id" UUID NOT NULL,
    "fecha" DATE NOT NULL,
    "horas_riego" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "es_riego_largo" BOOLEAN NOT NULL DEFAULT false,
    "fuente" "fuente_dato" NOT NULL DEFAULT 'manual',
    "usuario_id" UUID,
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "registro_riego_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "riego_eventos" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "bloque_id" UUID NOT NULL,
    "fecha_apertura" TIMESTAMPTZ(6) NOT NULL,
    "fecha_cierre" TIMESTAMPTZ(6),
    "duracion_reloj_horas" DECIMAL(6,2),
    "horas_regadas" DECIMAL(6,2),
    "caudal_m3h" DECIMAL(8,2),
    "m3_totalizados" DECIMAL(9,2),
    "fuente" "fuente_dato" NOT NULL DEFAULT 'icc_pro',
    "creado_en" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "riego_eventos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "clima_diario" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "campo_id" UUID NOT NULL,
    "fecha" DATE NOT NULL,
    "eto" DECIMAL(5,2),
    "precipitacion_mm" DECIMAL(6,2),
    "temp_max" DECIMAL(4,1),
    "temp_min" DECIMAL(4,1),
    "fuente" "fuente_dato" NOT NULL DEFAULT 'manual',

    CONSTRAINT "clima_diario_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "eto_historico_anual" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "campo_id" UUID NOT NULL,
    "anio" SMALLINT NOT NULL,
    "mes" SMALLINT NOT NULL,
    "eto_mm" DECIMAL(6,2) NOT NULL,

    CONSTRAINT "eto_historico_anual_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "eto_plan_config" (
    "campo_id" UUID NOT NULL,
    "anios_promedio" INTEGER[],

    CONSTRAINT "eto_plan_config_pkey" PRIMARY KEY ("campo_id")
);

-- CreateTable
CREATE TABLE "plan_semana" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "campo_id" UUID NOT NULL,
    "lunes" DATE NOT NULL,
    "modo" TEXT NOT NULL DEFAULT 'historico',
    "frecuencia_dias" SMALLINT NOT NULL DEFAULT 2,
    "et0" JSONB NOT NULL,
    "et0_real" JSONB,
    "lluvia" JSONB NOT NULL,
    "horas_disponibles_por_sector" JSONB,
    "actualizado_en" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "plan_semana_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "plan_bloque_dia" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "plan_id" UUID NOT NULL,
    "bloque_id" UUID NOT NULL,
    "dia" SMALLINT NOT NULL,
    "horas" DECIMAL(5,2),
    "origen" TEXT,
    "riego_largo" BOOLEAN NOT NULL DEFAULT false,
    "color" TEXT,
    "nota" TEXT NOT NULL DEFAULT '',

    CONSTRAINT "plan_bloque_dia_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ayuda_contextual" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "campo_id" UUID NOT NULL,
    "zona" TEXT NOT NULL,
    "mes" SMALLINT NOT NULL,
    "texto" TEXT NOT NULL,

    CONSTRAINT "ayuda_contextual_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "caudalimetro_mensual" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "bloque_id" UUID NOT NULL,
    "anio" SMALLINT NOT NULL,
    "mes" SMALLINT NOT NULL,
    "m3_reales" DECIMAL(9,2),

    CONSTRAINT "caudalimetro_mensual_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "campos_codigo_key" ON "campos"("codigo");

-- CreateIndex
CREATE UNIQUE INDEX "usuarios_email_key" ON "usuarios"("email");

-- CreateIndex
CREATE INDEX "usuarios_campos_campo_id_idx" ON "usuarios_campos"("campo_id");

-- CreateIndex
CREATE INDEX "integraciones_campo_campo_id_idx" ON "integraciones_campo"("campo_id");

-- CreateIndex
CREATE UNIQUE INDEX "integraciones_campo_campo_id_proveedor_key" ON "integraciones_campo"("campo_id", "proveedor");

-- CreateIndex
CREATE UNIQUE INDEX "plantilla_riego_meses_plantilla_id_mes_key" ON "plantilla_riego_meses"("plantilla_id", "mes");

-- CreateIndex
CREATE INDEX "bloques_campo_id_idx" ON "bloques"("campo_id");

-- CreateIndex
CREATE UNIQUE INDEX "bloques_campo_id_codigo_key" ON "bloques"("campo_id", "codigo");

-- CreateIndex
CREATE UNIQUE INDEX "riego_largo_override_bloque_id_key" ON "riego_largo_override"("bloque_id");

-- CreateIndex
CREATE UNIQUE INDEX "programa_diario_campo_id_fecha_key" ON "programa_diario"("campo_id", "fecha");

-- CreateIndex
CREATE UNIQUE INDEX "programa_diario_turno_programa_id_orden_key" ON "programa_diario_turno"("programa_id", "orden");

-- CreateIndex
CREATE UNIQUE INDEX "programa_diario_bloque_turno_id_bloque_id_key" ON "programa_diario_bloque"("turno_id", "bloque_id");

-- CreateIndex
CREATE INDEX "registro_riego_bloque_id_fecha_idx" ON "registro_riego"("bloque_id", "fecha");

-- CreateIndex
CREATE UNIQUE INDEX "registro_riego_bloque_id_fecha_key" ON "registro_riego"("bloque_id", "fecha");

-- CreateIndex
CREATE INDEX "riego_eventos_bloque_id_fecha_apertura_idx" ON "riego_eventos"("bloque_id", "fecha_apertura");

-- CreateIndex
CREATE INDEX "clima_diario_campo_id_fecha_idx" ON "clima_diario"("campo_id", "fecha");

-- CreateIndex
CREATE UNIQUE INDEX "clima_diario_campo_id_fecha_key" ON "clima_diario"("campo_id", "fecha");

-- CreateIndex
CREATE UNIQUE INDEX "eto_historico_anual_campo_id_anio_mes_key" ON "eto_historico_anual"("campo_id", "anio", "mes");

-- CreateIndex
CREATE INDEX "plan_semana_campo_id_lunes_idx" ON "plan_semana"("campo_id", "lunes");

-- CreateIndex
CREATE UNIQUE INDEX "plan_semana_campo_id_lunes_key" ON "plan_semana"("campo_id", "lunes");

-- CreateIndex
CREATE INDEX "plan_bloque_dia_bloque_id_dia_idx" ON "plan_bloque_dia"("bloque_id", "dia");

-- CreateIndex
CREATE UNIQUE INDEX "plan_bloque_dia_plan_id_bloque_id_dia_key" ON "plan_bloque_dia"("plan_id", "bloque_id", "dia");

-- CreateIndex
CREATE UNIQUE INDEX "ayuda_contextual_campo_id_zona_mes_key" ON "ayuda_contextual"("campo_id", "zona", "mes");

-- CreateIndex
CREATE INDEX "caudalimetro_mensual_bloque_id_anio_idx" ON "caudalimetro_mensual"("bloque_id", "anio");

-- CreateIndex
CREATE UNIQUE INDEX "caudalimetro_mensual_bloque_id_anio_mes_key" ON "caudalimetro_mensual"("bloque_id", "anio", "mes");

-- AddForeignKey
ALTER TABLE "usuarios_campos" ADD CONSTRAINT "usuarios_campos_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "usuarios_campos" ADD CONSTRAINT "usuarios_campos_campo_id_fkey" FOREIGN KEY ("campo_id") REFERENCES "campos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "integraciones_campo" ADD CONSTRAINT "integraciones_campo_campo_id_fkey" FOREIGN KEY ("campo_id") REFERENCES "campos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plantillas_riego" ADD CONSTRAINT "plantillas_riego_campo_id_fkey" FOREIGN KEY ("campo_id") REFERENCES "campos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plantilla_riego_meses" ADD CONSTRAINT "plantilla_riego_meses_plantilla_id_fkey" FOREIGN KEY ("plantilla_id") REFERENCES "plantillas_riego"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bloques" ADD CONSTRAINT "bloques_campo_id_fkey" FOREIGN KEY ("campo_id") REFERENCES "campos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bloques" ADD CONSTRAINT "bloques_plantilla_riego_id_fkey" FOREIGN KEY ("plantilla_riego_id") REFERENCES "plantillas_riego"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "riego_largo_override" ADD CONSTRAINT "riego_largo_override_campo_id_fkey" FOREIGN KEY ("campo_id") REFERENCES "campos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "riego_largo_override" ADD CONSTRAINT "riego_largo_override_bloque_id_fkey" FOREIGN KEY ("bloque_id") REFERENCES "bloques"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "programa_diario" ADD CONSTRAINT "programa_diario_campo_id_fkey" FOREIGN KEY ("campo_id") REFERENCES "campos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "programa_diario_turno" ADD CONSTRAINT "programa_diario_turno_programa_id_fkey" FOREIGN KEY ("programa_id") REFERENCES "programa_diario"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "programa_diario_bloque" ADD CONSTRAINT "programa_diario_bloque_turno_id_fkey" FOREIGN KEY ("turno_id") REFERENCES "programa_diario_turno"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "programa_diario_bloque" ADD CONSTRAINT "programa_diario_bloque_bloque_id_fkey" FOREIGN KEY ("bloque_id") REFERENCES "bloques"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registro_riego" ADD CONSTRAINT "registro_riego_bloque_id_fkey" FOREIGN KEY ("bloque_id") REFERENCES "bloques"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "registro_riego" ADD CONSTRAINT "registro_riego_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "riego_eventos" ADD CONSTRAINT "riego_eventos_bloque_id_fkey" FOREIGN KEY ("bloque_id") REFERENCES "bloques"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "clima_diario" ADD CONSTRAINT "clima_diario_campo_id_fkey" FOREIGN KEY ("campo_id") REFERENCES "campos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eto_historico_anual" ADD CONSTRAINT "eto_historico_anual_campo_id_fkey" FOREIGN KEY ("campo_id") REFERENCES "campos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "eto_plan_config" ADD CONSTRAINT "eto_plan_config_campo_id_fkey" FOREIGN KEY ("campo_id") REFERENCES "campos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_semana" ADD CONSTRAINT "plan_semana_campo_id_fkey" FOREIGN KEY ("campo_id") REFERENCES "campos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_bloque_dia" ADD CONSTRAINT "plan_bloque_dia_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "plan_semana"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "plan_bloque_dia" ADD CONSTRAINT "plan_bloque_dia_bloque_id_fkey" FOREIGN KEY ("bloque_id") REFERENCES "bloques"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ayuda_contextual" ADD CONSTRAINT "ayuda_contextual_campo_id_fkey" FOREIGN KEY ("campo_id") REFERENCES "campos"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "caudalimetro_mensual" ADD CONSTRAINT "caudalimetro_mensual_bloque_id_fkey" FOREIGN KEY ("bloque_id") REFERENCES "bloques"("id") ON DELETE CASCADE ON UPDATE CASCADE;

