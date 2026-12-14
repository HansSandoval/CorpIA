# CorpIA — Planificación y riego

Aplicación web de Córpora Agrícola para el fundo **La Redonda** (paltos Hass). Reemplaza las planillas de
Excel del riego: planificar la semana, programar el día, comparar con lo que realmente se regó, llevar la
fertilización y organizar los turnos del personal de riego.

## Módulos

| Módulo | Qué hace |
|---|---|
| **Resumen** | El campo de un vistazo y el resumen ejecutivo de la semana, que se puede enviar por correo o bajar en PDF. |
| **Planificación** | Horas de riego por bloque y día, con la reposición de ETo calculada sola; plan automático y programación diaria por hora. |
| **Riego automatizado** | Lo que se regó de verdad, a partir de los informes del controlador ICC, comparado con el plan. |
| **Fertilización** | Programa del mes, orden del día para la caseta y control de lo aplicado. |
| **Turnos** | Turnos del personal de riego según la planificación: noches, días, tardes, horas extra sugeridas, bonos y pago del mes. |
| **Estación climática** | ETo diaria e histórico mensual. |
| **Usuarios** | Cuentas, roles y registro de auditoría. |

## Estructura

```
backend/      API: NestJS + Prisma + PostgreSQL
frontend/     Aplicación web: React + Vite + TypeScript
ops/          Servidor: Caddy, Postgres y respaldos
scripts/      Despliegue y exportación de la base
docs/         Guías de despliegue, diseño y auditorías
referencia/   Material de origen: planilla, especificaciones y lógica en Python
```

## Cómo correrlo

Requiere **Node 22**. Para usar la API, además, **PostgreSQL 17**.

**Solo la interfaz, con datos ficticios** (sin base ni inicio de sesión):

```bash
cd frontend
npm ci
npm run dev -- --mode prueba --port 5199     # http://localhost:5199/prueba.html
```

**Aplicación completa:**

```bash
# API
cd backend
npm ci
cp .env.example .env            # completar DATABASE_URL y JWT_SECRET
npm run db:setup                # crea la base y la deja lista
npm run crear-admin -- --email correo@dominio.cl --nombre "Nombre Apellido"
npm run start:dev               # http://localhost:3000

# Interfaz, en otra terminal
cd frontend
npm ci
cp .env.example .env.local      # VITE_USE_MOCK=false
npm run dev                     # http://localhost:5173
```

No hay contraseñas iniciales: cada cuenta elige la suya con un enlace de un solo uso.

## Pruebas

```bash
cd backend  && npm run typecheck && npm test
cd frontend && npm run typecheck && npm test
```

## Seguridad

- El inicio de sesión es obligatorio y los permisos por rol y campo se validan en el servidor.
- Las claves van solo en archivos `.env`, que no se suben al repositorio; los `.env.example` traen valores de muestra.
- La API usa en producción un usuario de base de datos que no puede cambiar la estructura.
- Los guardados llevan control de versión: si otra persona guardó antes, se avisa en vez de pisar su trabajo.

## Documentación

- [Despliegue y operación](docs/DESPLIEGUE.md) · [Paso a paso del servidor](docs/DESPLIEGUE-OFICIAL.md)
- [Diseño de la planificación](PLANIFICACION_DISEÑO.md) · [Diseño de la fertilización](docs/FERTILIZACION-DISEÑO.md)
- [Arquitectura inicial](ARQUITECTURA_FASE1.md) · [Esquema de la base](schema_planificacion_riego.sql)
- Auditorías: [escalabilidad](AUDITORIA-ESCALABILIDAD.md) · [septiembre 2026](docs/AUDITORIA-2026-09-25.md) · [octubre 2026](docs/AUDITORIA-2026-10-16.md)
