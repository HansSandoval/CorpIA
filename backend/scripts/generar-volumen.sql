-- Volumen sintético para pruebas de carga (NUNCA correr contra la base real).
-- Parte de una base con migraciones + seed de La Redonda y agrega:
--   19 campos más (copias de La Redonda: 20 campos, 920 bloques),
--   10 temporadas (2016-05 → hoy) de registro de riego, clima y planes semanales,
--   2 años de programa diario, caudalímetro y ~2 millones de filas de auditoría.
-- Idempotente a medias: ON CONFLICT DO NOTHING donde hay unicidad.
\set ON_ERROR_STOP on
SET synchronous_commit = off;
SELECT setseed(0.42);

-- 1) Campos y su configuración ---------------------------------------------
INSERT INTO campos (codigo, nombre)
SELECT 'campo-' || lpad(n::text, 2, '0'), 'Campo sintético ' || n FROM generate_series(1, 19) n
ON CONFLICT (codigo) DO NOTHING;

CREATE TEMP TABLE origen AS SELECT id FROM campos WHERE codigo = 'la-redonda';
CREATE TEMP TABLE destinos AS SELECT id FROM campos WHERE codigo LIKE 'campo-%';

INSERT INTO plantillas_riego (campo_id, clave, nombre)
SELECT d.id, p.clave, p.nombre FROM destinos d CROSS JOIN plantillas_riego p
WHERE p.campo_id = (SELECT id FROM origen)
ON CONFLICT (campo_id, clave) DO NOTHING;

INSERT INTO plantilla_riego_meses (plantilla_id, mes, estado_fenologico, pct_reposicion, mm_riego_base, riegos_largos, observaciones)
SELECT pd.id, m.mes, m.estado_fenologico, m.pct_reposicion, m.mm_riego_base, m.riegos_largos, m.observaciones
FROM plantilla_riego_meses m
JOIN plantillas_riego po ON po.id = m.plantilla_id AND po.campo_id = (SELECT id FROM origen)
JOIN plantillas_riego pd ON pd.clave = po.clave AND pd.campo_id IN (SELECT id FROM destinos)
ON CONFLICT (plantilla_id, mes) DO NOTHING;

INSERT INTO bloques (campo_id, plantilla_riego_id, codigo, sector, orientacion, horas_normales, especie, variedad,
                     anio_plantacion, superficie_ha, precipitacion_sistema_mmh, caudal_lts_seg, riego_largo_activo, riego_largo_frecuencia_dias)
SELECT d.id, pd.id, b.codigo, b.sector, b.orientacion, b.horas_normales, b.especie, b.variedad,
       b.anio_plantacion, b.superficie_ha, b.precipitacion_sistema_mmh, b.caudal_lts_seg, true, 15
FROM bloques b
JOIN plantillas_riego po ON po.id = b.plantilla_riego_id
CROSS JOIN destinos d
JOIN plantillas_riego pd ON pd.campo_id = d.id AND pd.clave = po.clave
WHERE b.campo_id = (SELECT id FROM origen)
ON CONFLICT (campo_id, codigo) DO NOTHING;

INSERT INTO eto_historico_anual (campo_id, anio, mes, eto_mm)
SELECT d.id, e.anio, e.mes, e.eto_mm FROM destinos d CROSS JOIN eto_historico_anual e WHERE e.campo_id = (SELECT id FROM origen)
ON CONFLICT (campo_id, anio, mes) DO NOTHING;
INSERT INTO eto_plan_config (campo_id, anios_promedio)
SELECT d.id, c.anios_promedio FROM destinos d CROSS JOIN eto_plan_config c WHERE c.campo_id = (SELECT id FROM origen)
ON CONFLICT (campo_id) DO NOTHING;
INSERT INTO ayuda_contextual (campo_id, zona, mes, texto)
SELECT d.id, a.zona, a.mes, a.texto FROM destinos d CROSS JOIN ayuda_contextual a WHERE a.campo_id = (SELECT id FROM origen)
ON CONFLICT (campo_id, zona, mes) DO NOTHING;

-- 2) Series de tiempo: 10 temporadas -----------------------------------------
-- Riego: cada bloque riega ~40 % de los días (2 h) y un riego largo (8 h) cada 15 días.
INSERT INTO registro_riego (bloque_id, fecha, horas_riego, es_riego_largo, fuente)
SELECT b.id, f::date,
       CASE WHEN (f::date - date '2016-05-01' + abs(hashtext(b.id::text)) % 15) % 15 = 0 THEN 8 ELSE 2 END,
       (f::date - date '2016-05-01' + abs(hashtext(b.id::text)) % 15) % 15 = 0,
       'icc_pro'
FROM bloques b
CROSS JOIN generate_series(date '2016-05-01', current_date - 1, interval '1 day') f
WHERE random() < 0.4 OR (f::date - date '2016-05-01' + abs(hashtext(b.id::text)) % 15) % 15 = 0
ON CONFLICT (bloque_id, fecha) DO NOTHING;

INSERT INTO clima_diario (campo_id, fecha, eto, precipitacion_mm, fuente)
SELECT c.id, f::date,
       round((2.5 + 2.5 * sin(2 * pi() * (extract(doy FROM f) - 80) / 365.0) + random())::numeric, 2),
       CASE WHEN random() < 0.08 THEN round((random() * 20)::numeric, 1) ELSE 0 END,
       'wiseconn'
FROM campos c CROSS JOIN generate_series(date '2016-05-01', current_date - 1, interval '1 day') f
ON CONFLICT (campo_id, fecha) DO NOTHING;

-- Planes semanales guardados (cabecera + ~3 celdas por bloque y semana).
INSERT INTO plan_semana (campo_id, lunes, modo, frecuencia_dias, et0, et0_real, lluvia, horas_disponibles_por_sector, actualizado_en)
SELECT c.id, l::date, 'historico', 2, '[3,3,3,3,3,3,3]', '[null,null,null,null,null,null,null]', '[0,0,0,0,0,0,0]', '{}', now()
FROM campos c CROSS JOIN generate_series(date '2016-05-02', current_date, interval '7 days') l
ON CONFLICT (campo_id, lunes) DO NOTHING;

INSERT INTO plan_bloque_dia (plan_id, bloque_id, dia, horas, origen, riego_largo, color, nota)
SELECT p.id, b.id, d, 2, CASE WHEN d = 0 THEN 'manual' ELSE 'auto' END, false, NULL, ''
FROM plan_semana p
JOIN bloques b ON b.campo_id = p.campo_id
CROSS JOIN (VALUES (0), (2), (4)) AS dd(d)
WHERE NOT EXISTS (SELECT 1 FROM plan_bloque_dia x WHERE x.plan_id = p.id)
ON CONFLICT (plan_id, bloque_id, dia) DO NOTHING;

-- Programa diario: 2 años, 10 turnos por día, un bloque por sector en cada uno.
INSERT INTO programa_diario (campo_id, fecha, nota, actualizado_en)
SELECT c.id, f::date, NULL, now()
FROM campos c CROSS JOIN generate_series(current_date - 730, current_date, interval '1 day') f
ON CONFLICT (campo_id, fecha) DO NOTHING;

INSERT INTO programa_diario_turno (programa_id, orden, hora_inicio)
SELECT p.id, o, to_char(time '17:30' + (o || ' hour')::interval, 'HH24:MI')
FROM programa_diario p CROSS JOIN generate_series(0, 9) o
ON CONFLICT (programa_id, orden) DO NOTHING;

INSERT INTO programa_diario_bloque (turno_id, bloque_id)
SELECT t.id, b.id
FROM programa_diario_turno t
JOIN programa_diario p ON p.id = t.programa_id
JOIN LATERAL (
  SELECT DISTINCT ON (sector) id FROM bloques
  WHERE campo_id = p.campo_id
  ORDER BY sector, (abs(hashtext(id::text || t.orden::text)) % 97)
) b ON true
ON CONFLICT (turno_id, bloque_id) DO NOTHING;

-- Caudalímetro mensual: 10 temporadas.
INSERT INTO caudalimetro_mensual (bloque_id, anio, mes, m3_reales)
SELECT b.id, extract(year FROM m)::int, extract(month FROM m)::int, round((500 + random() * 2500)::numeric, 2)
FROM bloques b CROSS JOIN generate_series(date '2016-05-01', current_date, interval '1 month') m
ON CONFLICT (bloque_id, anio, mes) DO NOTHING;

-- Auditoría: ~2 millones de eventos en 10 años.
INSERT INTO auditoria (accion, campo, detalle, ip, creado_en)
SELECT (ARRAY['login', 'PUT /campos/:campoId/planificacion/semana', 'PUT /campos/:campoId/programa-diario', 'login_fallido'])[1 + (g % 4)],
       'la-redonda', NULL, '10.0.0.' || (g % 250),
       timestamptz '2016-05-01' + (g * interval '160 seconds')
FROM generate_series(1, 2000000) g;

ANALYZE;
