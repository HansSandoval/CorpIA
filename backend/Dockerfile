# CorpIA — API (NestJS + Prisma). Tres imágenes desde el mismo archivo:
#
#   migrar   migraciones + datos de referencia + scripts de operación (crear-admin). Lleva las
#            dependencias de desarrollo (prisma CLI, ts-node). Se corre una vez por despliegue.
#   runtime  la API: solo dependencias de producción, usuario sin privilegios, sin código fuente.
#
# Node 22 = la versión con la que se desarrolla y se prueba el proyecto.

# ── dependencias ────────────────────────────────────────────────────────────────
FROM node:22-bookworm-slim AS deps
WORKDIR /app
# Prisma necesita OpenSSL para hablar con Postgres.
RUN apt-get update \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# ── compilación ─────────────────────────────────────────────────────────────────
FROM deps AS build
COPY tsconfig.json tsconfig.build.json nest-cli.json ./
COPY src ./src
COPY prisma ./prisma
RUN npx prisma generate && npm run build

# ── imagen de migraciones y operación ───────────────────────────────────────────
FROM build AS migrar
COPY scripts ./scripts
COPY assets ./assets
RUN chown -R node:node /app
USER node
# Aplica las migraciones y siembra los datos de referencia SOLO si la base está vacía
# (ver el encabezado de prisma/seed.ts). Nunca borra nada.
CMD ["sh", "-c", "npx prisma migrate deploy && npx prisma db seed"]

# ── sin dependencias de desarrollo (conserva el cliente de Prisma ya generado) ──
FROM build AS podar
RUN npm prune --omit=dev --no-audit --no-fund

# ── imagen de ejecución ─────────────────────────────────────────────────────────
FROM node:22-bookworm-slim AS runtime
# `upgrade`: parches de seguridad del sistema publicados después de la imagen base. npm/corepack se quitan: la API
# solo ejecuta `node dist/main.js` y llevan dependencias propias con avisos de seguridad que aquí no se usan.
RUN apt-get update \
 && apt-get -y upgrade \
 && apt-get install -y --no-install-recommends openssl ca-certificates \
 && rm -rf /var/lib/apt/lists/* \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack

ENV NODE_ENV=production \
    PORT=3000 \
    TZ=America/Santiago \
    # Tope de memoria de Node: por debajo del límite del contenedor, para que el recolector de
    # basura trabaje antes de que el sistema mate el proceso.
    NODE_OPTIONS=--max-old-space-size=384

WORKDIR /app
COPY --from=podar --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./
COPY --chown=node:node assets ./assets

USER node
EXPOSE 3000

# El contenedor queda "unhealthy" si la API o la base no responden (GET /salud).
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/salud').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist/main.js"]
