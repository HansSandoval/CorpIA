-- Se ejecuta DESPUÉS de restaurar una base que viene de otro entorno (desarrollo/pruebas), antes de abrirla a los usuarios.
--
--   psql -v admin_email=correo@dominio.cl -f neutralizar-usuarios.sql
--
-- Efecto: NINGUNA contraseña vieja sigue valiendo (podría ser la clave inicial antigua o de pruebas), todas las sesiones
-- emitidas se invalidan, y solo queda activo el administrador indicado; las demás cuentas quedan desactivadas (no se
-- borran: el administrador las reactiva desde «Usuarios» y cada persona elige su contraseña con un enlace nuevo).
-- El administrador recibe su enlace con:  docker compose run --rm migrar npm run crear-admin -- --email ... --nombre ...
\set ON_ERROR_STOP on
-- (psql no sustituye variables dentro de DO $$ … $$, por eso la comprobación usa \if)
SELECT count(*) = 1 AS existe FROM usuarios WHERE email = lower(:'admin_email') \gset
\if :existe
\else
  \echo 'ERROR: el correo' :admin_email 'no existe en usuarios de la base restaurada. No se cambió nada.'
  \quit 3
\endif

BEGIN;

UPDATE usuarios SET
  password_hash = 'sin-contrasena',          -- no es un hash válido: ninguna contraseña coincide
  debe_cambiar_password = true,
  intentos_fallidos = 0,
  bloqueado_hasta = NULL,
  token_version = token_version + 1,
  activo = (email = lower(:'admin_email')),
  rol = CASE WHEN email = lower(:'admin_email') THEN 'admin' ELSE rol END,
  actualizado_en = now();

DELETE FROM tokens_recuperacion;

COMMIT;
SELECT email, rol, activo FROM usuarios ORDER BY activo DESC, email;
