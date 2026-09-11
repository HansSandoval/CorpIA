-- ============================================================
-- ESQUEMA: Planificación de riego multi-campo
-- ============================================================
-- Basado en el análisis del archivo Registro_Riegos_-_2026.xlsx.
-- Ver ARQUITECTURA_FASE1.md (v2) para el contexto completo. Los cambios [v2]
-- respecto de la primera versión de este esquema están marcados abajo.
-- Supuestos documentados aquí porque no vienen de una fuente externa:
--   - Todos los campos usan los mismos parámetros de planificación
--     (confirmado por el usuario); por eso las plantillas de riego
--     son compartibles entre bloques en vez de tener una tabla
--     "flexible" tipo JSONB por campo.
--   - "Riego largo": en la fuente aparece de DOS formas — como DURACIÓN
--     (col "Riegos largos" = "x2 de 4hr" en Programa riego Paltos LR) y como
--     FRECUENCIA (~15 días, en Seguimiento Riegos Semanal). Este esquema lo
--     modela como frecuencia + factor de duración por bloque. DECIDIR cuál es
--     la representación correcta (ARQUITECTURA_FASE1 §8.6).
--   - [v2] Dos proveedores externos, no tres: WiseConn y DropControl son el
--     MISMO sistema (misma API api.wiseconn.com, misma cuenta; "DropControl"
--     es el nombre comercial). ICC PRO es de otro fabricante (Mottech) y es
--     una API REST on-premise con OAuth2, no una API key. El campo `fuente`
--     en clima_diario / registro_riego / riego_eventos existe para soportar
--     auto-llenado sin perder trazabilidad de qué dato es manual.
--   - El ETo histórico es un "normal" único por mes/campo (no una serie
--     año a año) y se carga una sola vez (col "Et prom 2023-25" del Excel);
--     se mantiene disponible en paralelo al dato en vivo, no se reemplaza.
--   - [v2] El ETo en vivo de WiseConn es por ESTACIÓN meteorológica (nivel
--     campo), no por bloque: solo algunas zonas exponen ETo, las de cultivo
--     exponen Etc. Ver ARQUITECTURA_FASE1 §5.1.
--   - [v2] Cada campo tiene sus propias credenciales por proveedor. WiseConn
--     usa una api_key; ICC PRO usa client_id + client_secret + usuario +
--     password + host. Por eso integraciones_campo guarda un JSON cifrado,
--     no una sola clave.
--   - Roles confirmados: admin, jefe (visualización y consolidados,
--     potencialmente sobre varios campos) y operador (registro diario).
--     [v2] Unificar nomenclatura con agro-plataforma (ARQUITECTURA_FASE1 §8.2).
-- ============================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================
-- CAMPOS (fundos) y USUARIOS — núcleo multi-tenant
-- ============================================================

CREATE TABLE campos (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    -- Identificador estable que usa la app (ej. 'la-redonda'). Toda la app
    -- referencia el campo por este código, no por el UUID ni por el nombre.
    codigo      TEXT NOT NULL UNIQUE,
    nombre      TEXT NOT NULL,
    creado_en   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE usuarios (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    nombre          TEXT NOT NULL,
    email           TEXT NOT NULL UNIQUE,
    password_hash   TEXT NOT NULL,
    activo          BOOLEAN NOT NULL DEFAULT true,
    creado_en       TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Un usuario puede trabajar en más de un campo, con distinto rol en cada uno.
-- Este es el punto donde se aplica el aislamiento multi-tenant: toda consulta
-- del backend debe filtrar por los campo_id a los que el usuario autenticado
-- tiene acceso en esta tabla, nunca confiar en un filtro hecho en el cliente.
-- 'jefe' es de solo visualización, incluidos consolidados entre varios
-- campos si el usuario está vinculado a más de uno en esta misma tabla.
-- Si más adelante los permisos se vuelven más finos que estos tres roles,
-- esto se reemplaza por una tabla de permisos propiamente tal, sin romper
-- lo que ya exista — no hace falta anticiparlo ahora.
CREATE TYPE rol_usuario AS ENUM ('admin', 'jefe', 'operador');

CREATE TABLE usuarios_campos (
    usuario_id  UUID NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    campo_id    UUID NOT NULL REFERENCES campos(id) ON DELETE CASCADE,
    rol         rol_usuario NOT NULL DEFAULT 'operador',
    PRIMARY KEY (usuario_id, campo_id)
);

-- ============================================================
-- INTEGRACIONES POR CAMPO — credenciales por campo/proveedor
-- ============================================================
-- [v2] Dos proveedores: 'wiseconn' (== DropControl, API de nube) e 'icc_pro'
-- (API REST on-premise de Mottech, OAuth2). Las credenciales NUNCA se guardan
-- en texto plano: se cifra en la capa de aplicación un JSON cuya forma depende
-- del proveedor, con una clave maestra fuera de la base (variable de entorno o
-- gestor de secretos), y se descifra solo en memoria cuando el job la necesita.
--   wiseconn -> { "api_key": "..." }
--   icc_pro  -> { "base_url": "http://IP:puerto/iccpro", "client_id": "...",
--                 "client_secret": "...", "usuario": "...", "password": "..." }

CREATE TYPE proveedor_integracion AS ENUM ('wiseconn', 'icc_pro');

CREATE TABLE integraciones_campo (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campo_id                UUID NOT NULL REFERENCES campos(id) ON DELETE CASCADE,
    proveedor               proveedor_integracion NOT NULL,
    -- JSON cifrado (ver arriba). TODO: implementar el cifrado antes de guardar
    -- credenciales reales (ARQUITECTURA_FASE1 §3.5).
    credenciales_cifradas   BYTEA NOT NULL,
    activo                  BOOLEAN NOT NULL DEFAULT true,
    ultima_sincronizacion   TIMESTAMPTZ,
    creado_en               TIMESTAMPTZ NOT NULL DEFAULT now(),
    actualizado_en          TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (campo_id, proveedor)
);

-- ============================================================
-- PLANTILLAS DE RIEGO — equivalente a "Programa riego Paltos LR"
-- ============================================================
-- Varios bloques pueden apuntar a la misma plantilla. Si en el futuro
-- aparece una variedad o método realmente distinto, se crea una plantilla
-- nueva y se reasignan los bloques correspondientes — sin migración de
-- esquema.

CREATE TABLE plantillas_riego (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campo_id        UUID NOT NULL REFERENCES campos(id) ON DELETE CASCADE,
    nombre          TEXT NOT NULL,          -- ej. "Paltos Hass estándar"
    creado_en       TIMESTAMPTZ NOT NULL DEFAULT now(),
    actualizado_en  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE plantilla_riego_meses (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plantilla_id        UUID NOT NULL REFERENCES plantillas_riego(id) ON DELETE CASCADE,
    mes                 SMALLINT NOT NULL CHECK (mes BETWEEN 1 AND 12),
    estado_fenologico   TEXT NOT NULL,          -- ej. "Floración y cuaja"
    pct_reposicion      NUMERIC(5,4) NOT NULL,  -- fracción: 0.85 = 85%
    -- [v2] En el Excel actual es 5.34 plano para los 12 meses (constante por
    -- plantilla, sin fórmula). Se deja por-mes por flexibilidad. DECIDIR si el
    -- valor real es este o tasa_emisor × horas_nominales del bloque
    -- (6001P: 2.667 × 2 = 5.33). Ver ARQUITECTURA_FASE1 §8.7.
    mm_riego_base       NUMERIC(6,2) NOT NULL,
    observaciones       TEXT,
    actualizado_en      TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (plantilla_id, mes)
);

-- ============================================================
-- BLOQUES (sectores) — equivalente a la hoja "BD"
-- ============================================================

CREATE TABLE bloques (
    id                              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campo_id                        UUID NOT NULL REFERENCES campos(id) ON DELETE CASCADE,
    plantilla_riego_id              UUID REFERENCES plantillas_riego(id),
    codigo                          TEXT NOT NULL,      -- ej. "6001P"
    especie                         TEXT,
    variedad                        TEXT,
    anio_plantacion                 SMALLINT,
    superficie_ha                   NUMERIC(6,2),
    distancia_hilera_m              NUMERIC(4,2),
    distancia_sobre_hilera_m        NUMERIC(4,2),
    caudal_emisor_lh                NUMERIC(5,2),
    precipitacion_sistema_mmh       NUMERIC(6,3),   -- tasa del emisor, mm/h (BD col "PRECIPITACION SISTEMA")
    caudal_lts_seg                  NUMERIC(7,3),   -- caudal del bloque abierto, L/s (BD col "litros por segundo")
    -- Configuración de riego largo: frecuencia libre por bloque, ajustable
    -- según lo que el equipo de campo estime conveniente. [v2] La fuente
    -- también expresa el riego largo como duración ("x2 de 4hr"); acá se
    -- captura como frecuencia (días) + factor. Ver ARQUITECTURA_FASE1 §8.6.
    riego_largo_activo              BOOLEAN NOT NULL DEFAULT false,
    riego_largo_frecuencia_dias     SMALLINT,
    riego_largo_factor_duracion     NUMERIC(3,1) DEFAULT 2.0,
    activo                          BOOLEAN NOT NULL DEFAULT true,
    creado_en                       TIMESTAMPTZ NOT NULL DEFAULT now(),
    actualizado_en                  TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (campo_id, codigo)
);

-- ============================================================
-- REGISTRO DE RIEGO — reemplaza la bitácora "un día = una columna"
-- ============================================================
-- Formato largo (una fila por bloque+día) en vez del formato ancho del
-- Excel original. Esto es lo que permite que los resúmenes semanales y
-- mensuales sean una consulta agregada (GROUP BY fecha, bloque) en vez
-- de fórmulas INDEX/MATCH ancladas a posiciones de columna.

-- [v2] 'wiseconn' cubre lo que antes se llamaba 'dropcontrol' (mismo sistema).
CREATE TYPE fuente_dato AS ENUM ('manual', 'wiseconn', 'icc_pro');

CREATE TABLE registro_riego (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bloque_id       UUID NOT NULL REFERENCES bloques(id) ON DELETE CASCADE,
    fecha           DATE NOT NULL,
    horas_riego     NUMERIC(5,2) NOT NULL DEFAULT 0,
    es_riego_largo  BOOLEAN NOT NULL DEFAULT false,
    fuente          fuente_dato NOT NULL DEFAULT 'manual',
    usuario_id      UUID REFERENCES usuarios(id),   -- null si vino de una API
    creado_en       TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (bloque_id, fecha)
);

-- ============================================================
-- EVENTOS DE RIEGO — apertura/cierre real por sector, telemetría cruda
-- ============================================================
-- Distinto de registro_riego: esta tabla guarda cada apertura/cierre
-- real de un sector de riego, con caudal y m³ leídos del caudalímetro
-- — el dato crudo tal como llegaría de ICC PRO. registro_riego sigue
-- siendo el resumen diario (horas totales) que se compara contra el
-- plan; un proceso puede sumar los eventos del día ahí, sin que un
-- módulo dependa estructuralmente del otro.

CREATE TABLE riego_eventos (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bloque_id           UUID NOT NULL REFERENCES bloques(id) ON DELETE CASCADE,
    fecha_apertura      TIMESTAMPTZ NOT NULL,
    fecha_cierre        TIMESTAMPTZ,
    -- [v2] OJO: esto es TIEMPO DE RELOJ (cierre - apertura), NO horas regadas.
    -- El programa queda "abierto" esperando turno o presión y el reloj corre
    -- igual: el error puede ser de +1000% (ver ESPECIFICACION-APP-RIEGOS §4.2).
    -- Las horas regadas de verdad salen del delta de 'Agua Restante' del informe
    -- .xls, o del campo WaterTime de la API de ICC PRO (/api/accumulation/valves).
    -- Se guarda solo para auditar y para que se vea por qué no sirve.
    duracion_reloj_horas NUMERIC(6,2) GENERATED ALWAYS AS (
                            ROUND(EXTRACT(EPOCH FROM (fecha_cierre - fecha_apertura)) / 3600, 2)
                        ) STORED,
    -- Horas regadas reales, cuando se conocen (delta de Agua Restante / WaterTime).
    horas_regadas       NUMERIC(6,2),
    caudal_m3h          NUMERIC(8,2),
    m3_totalizados      NUMERIC(9,2),
    fuente              fuente_dato NOT NULL DEFAULT 'icc_pro',
    creado_en           TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Conversión m³ → mm calculada al consultar, no almacenada: usa la
-- superficie del bloque vigente en ese momento, así nunca queda
-- desactualizada si la superficie cambia (replante, remedición, etc.).
CREATE VIEW riego_eventos_mm AS
SELECT
    e.*,
    ROUND(e.m3_totalizados / NULLIF(b.superficie_ha, 0) / 10, 2) AS mm_equivalentes
FROM riego_eventos e
JOIN bloques b ON b.id = e.bloque_id;

-- ============================================================
-- CLIMA DIARIO — ETo y precipitación, con soporte de auto-llenado
-- ============================================================
-- El job programado que consulta WiseConn hace upsert aquí con
-- fuente='wiseconn'. Recomendación: en el upsert, no sobreescribir
-- una fila cuya fuente ya sea 'manual' — evita que una corrección hecha
-- a mano se pierda si la API reenvía un valor distinto para la misma
-- fecha. [v2] En WiseConn "precipitation" es agua APLICADA por el riego,
-- no lluvia; la lluvia es un sensor real aparte (ver wiseconn.py).

CREATE TABLE clima_diario (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campo_id            UUID NOT NULL REFERENCES campos(id) ON DELETE CASCADE,
    fecha               DATE NOT NULL,
    -- [v2] ETo de la ESTACIÓN del campo (un valor por campo/día), no por bloque.
    -- En WiseConn solo algunas zonas (estaciones meteo) exponen ETo. Al importar
    -- desde el Excel, normalizar coma/punto decimal: '2,93' y '4.83' conviven en
    -- la hoja "Registro Riegos" (ver TRASPASO-APP-RIEGOS §7.3).
    eto                 NUMERIC(5,2),
    precipitacion_mm    NUMERIC(6,2),
    temp_max            NUMERIC(4,1),
    temp_min            NUMERIC(4,1),
    fuente              fuente_dato NOT NULL DEFAULT 'manual',
    UNIQUE (campo_id, fecha)
);

-- ============================================================
-- ETO HISTÓRICO ANUAL — serie año × mes, editable
-- ============================================================
-- [v3, 2026-08-30] Antes era un valor único por mes. Se pasó a la serie
-- completa año × mes (la tabla M3:X15 de "Programa riego Paltos LR"), editable
-- desde la UI. El "normal" que usa la planificación se DERIVA al leer: promedio
-- de los años en eto_plan_config.anios_promedio. Ver PLANIFICACION_DISEÑO.md §4.2.

CREATE TABLE eto_historico_anual (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campo_id    UUID NOT NULL REFERENCES campos(id) ON DELETE CASCADE,
    anio        SMALLINT NOT NULL,
    mes         SMALLINT NOT NULL CHECK (mes BETWEEN 1 AND 12),
    eto_mm      NUMERIC(6,2) NOT NULL,
    UNIQUE (campo_id, anio, mes)
);

-- Qué años entran al promedio de ETo. Sin fila -> default de la app: todos los
-- años completos desde 2023.
CREATE TABLE eto_plan_config (
    campo_id        UUID PRIMARY KEY REFERENCES campos(id) ON DELETE CASCADE,
    anios_promedio  SMALLINT[] NOT NULL DEFAULT '{}'
);

-- ============================================================
-- CAUDALÍMETRO MENSUAL — m³ reales, equivalente a "Resumen mensual"
-- ============================================================
-- Lectura física del caudalímetro por bloque/mes, para conciliar contra
-- los m³ teóricos que se calculan a partir de registro_riego.

CREATE TABLE caudalimetro_mensual (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    bloque_id   UUID NOT NULL REFERENCES bloques(id) ON DELETE CASCADE,
    anio        SMALLINT NOT NULL,
    mes         SMALLINT NOT NULL CHECK (mes BETWEEN 1 AND 12),
    m3_reales   NUMERIC(9,2),
    UNIQUE (bloque_id, anio, mes)
);

-- [v4, 2026-08-31] Se eliminó `planificaciones` (objetivo mensual por bloque) y
-- el type `fuente_eto_planificacion`: nunca se poblaron y el módulo pasó a ser
-- semanal (plan_semana + plan_bloque_dia). Si vuelve la necesidad de un objetivo
-- mensual con trazabilidad de ETo, se re-crea como
-- `plan_objetivo_mes(campo_id, anio, mes, fuente_eto, eto_utilizado, ...)`.

-- ============================================================
-- PLAN SEMANA — el plan de riego de una semana (grilla editable)
-- ============================================================
-- [v4, 2026-08-31] Normalizado. La cabecera guarda la ETo/lluvia que el usuario
-- tenía a la vista (7 valores lun→dom, editables) y el modo del automático. Cada
-- celda con contenido va en plan_bloque_dia. Ver PLANIFICACION_DISEÑO.md §4.1.
-- [v6, 2026-09-04] `et0` pasa a ser el teórico (histórico) puro; `et0_real` es
-- lo medido de verdad (WiseConn/DropControl en Fase 2, hoy desde el Excel si
-- trae el dato) — null = sin dato ("–" en pantalla). El cálculo de reposición
-- usa `et0_real` cuando hay dato ese día, si no cae al teórico.

CREATE TABLE plan_semana (
    id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campo_id         UUID NOT NULL REFERENCES campos(id) ON DELETE CASCADE,
    lunes            DATE NOT NULL,
    modo             TEXT NOT NULL DEFAULT 'historico',   -- 'historico' | 'frecuencia'
    frecuencia_dias  SMALLINT NOT NULL DEFAULT 2,
    -- 7 valores lun→dom (con nulls). JSON: se leen/escriben siempre con la
    -- cabecera, no se consultan sueltos.
    et0              JSONB NOT NULL DEFAULT '[]',
    et0_real         JSONB,                                -- null = sin dato aún
    lluvia           JSONB NOT NULL DEFAULT '[]',
    -- Horas de turno manual por sector (7 valores lun→dom, con nulls) —
    -- capacidad vs. horas a regar, editable entre 8-24.
    horas_disponibles_por_sector JSONB,
    actualizado_en   TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (campo_id, lunes)
);

CREATE TABLE plan_bloque_dia (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    plan_id      UUID NOT NULL REFERENCES plan_semana(id) ON DELETE CASCADE,
    bloque_id    UUID NOT NULL REFERENCES bloques(id) ON DELETE CASCADE,
    dia          SMALLINT NOT NULL CHECK (dia BETWEEN 0 AND 6),   -- lun→dom
    horas        NUMERIC(5,2),
    origen       TEXT,        -- 'auto' | 'manual' | NULL (= riego real registrado)
    riego_largo  BOOLEAN NOT NULL DEFAULT false,
    color        TEXT,        -- 'rojo' | 'amarillo' | 'azul' | 'verde' | NULL
    nota         TEXT NOT NULL DEFAULT '',
    UNIQUE (plan_id, bloque_id, dia)
);

-- ============================================================
-- AYUDA CONTEXTUAL — las "Observaciones" del Excel, por zona × mes, editables
-- ============================================================

CREATE TABLE ayuda_contextual (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campo_id    UUID NOT NULL REFERENCES campos(id) ON DELETE CASCADE,
    zona        TEXT NOT NULL,      -- 'ORIENTE' | 'PONIENTE'
    mes         SMALLINT NOT NULL CHECK (mes BETWEEN 1 AND 12),
    texto       TEXT NOT NULL DEFAULT '',
    UNIQUE (campo_id, zona, mes)
);

-- ============================================================
-- RIEGO LARGO — override manual del ciclo/"próximo" por bloque
-- ============================================================
-- [v5] El próximo riego largo se calcula por defecto como último + 15 días
-- (columna riego_largo del Excel). Esta tabla deja override-arlo a mano (ej.
-- tras revisar la calicata) sin tocar la fecha real del último riego.
-- [v6] `proximo` y `frecuencia_dias` son independientes: `frecuencia_dias`
-- cambia el ciclo (default 15) con el que se sigue calculando
-- `próximo = último + frecuencia` mientras no haya un `proximo` fijado a mano;
-- `proximo` fija la fecha exacta y gana sobre el cálculo. Sin fila, o con
-- ambos en NULL = se usa el default (calculado con ciclo de 15 días).

CREATE TABLE riego_largo_override (
    campo_id        UUID NOT NULL REFERENCES campos(id) ON DELETE CASCADE,
    bloque_id       UUID NOT NULL UNIQUE REFERENCES bloques(id) ON DELETE CASCADE,
    proximo         DATE,
    frecuencia_dias INT,
    PRIMARY KEY (campo_id, bloque_id)
);

-- ============================================================
-- PROGRAMA DIARIO — qué bloque abre en cada turno de un día concreto, para no
-- salirse de la ventana de caudal del sistema (68-82 L/s). Normalizada como
-- plan_bloque_dia: solo se guardan turnos/asignaciones con contenido real, así
-- que un día típico son ~10-20 filas repartidas entre las dos tablas de abajo
-- y la base no crece pesada con el tiempo.
-- ============================================================

CREATE TABLE programa_diario (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    campo_id       UUID NOT NULL REFERENCES campos(id) ON DELETE CASCADE,
    fecha          DATE NOT NULL,
    nota           TEXT, -- instructivo editable arriba de la tabla (rojo, en el impreso/descargado)
    actualizado_en TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (campo_id, fecha)
);

CREATE TABLE programa_diario_turno (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    programa_id UUID NOT NULL REFERENCES programa_diario(id) ON DELETE CASCADE,
    orden       SMALLINT NOT NULL,
    hora_inicio VARCHAR(5) NOT NULL,   -- "HH:MM", 24h
    UNIQUE (programa_id, orden)
);

CREATE TABLE programa_diario_bloque (
    id        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    turno_id  UUID NOT NULL REFERENCES programa_diario_turno(id) ON DELETE CASCADE,
    bloque_id UUID NOT NULL REFERENCES bloques(id) ON DELETE CASCADE,
    UNIQUE (turno_id, bloque_id)
);

-- ============================================================
-- ÍNDICES — para las consultas más frecuentes (resúmenes por rango)
-- ============================================================

CREATE INDEX idx_registro_riego_bloque_fecha ON registro_riego (bloque_id, fecha);
CREATE INDEX idx_clima_diario_campo_fecha ON clima_diario (campo_id, fecha);
CREATE INDEX idx_bloques_campo ON bloques (campo_id);
CREATE INDEX idx_riego_eventos_bloque_fecha ON riego_eventos (bloque_id, fecha_apertura);
CREATE INDEX idx_integraciones_campo ON integraciones_campo (campo_id);
CREATE INDEX idx_plan_semana_campo ON plan_semana (campo_id, lunes);
CREATE INDEX idx_plan_bloque_dia_bloque ON plan_bloque_dia (bloque_id, dia);
CREATE INDEX idx_eto_historico_anual_campo ON eto_historico_anual (campo_id, mes);
CREATE INDEX idx_usuarios_campos_campo ON usuarios_campos (campo_id);
CREATE INDEX idx_caudalimetro_bloque ON caudalimetro_mensual (bloque_id, anio);
CREATE INDEX idx_programa_diario_campo_fecha ON programa_diario (campo_id, fecha);
CREATE INDEX idx_programa_diario_turno_programa ON programa_diario_turno (programa_id);
CREATE INDEX idx_programa_diario_bloque_turno ON programa_diario_bloque (turno_id);
