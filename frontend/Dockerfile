# CorpIA — frontend: se compila con Vite y se sirve con nginx SIN privilegios (puerto 8080).
FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY . .
# Misma dirección para la API (nginx la reenvía): así no hay CORS ni se escribe un dominio en el código.
ARG VITE_USE_MOCK=false
ARG VITE_API_URL=/api
ENV VITE_USE_MOCK=${VITE_USE_MOCK} \
    VITE_API_URL=${VITE_API_URL}
RUN npm run build

FROM nginxinc/nginx-unprivileged:1.27-alpine AS runtime
# Parches de seguridad del sistema posteriores a la imagen base (se vuelve a un usuario sin privilegios).
USER root
RUN apk upgrade --no-cache
USER nginx
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY nginx-seguridad.inc /etc/nginx/conf.d/seguridad.inc
COPY nginx-acceso.inc /etc/nginx/conf.d/acceso.inc
COPY --from=build /app/dist /usr/share/nginx/html
# Un error en la configuración corta la construcción (y el despliegue) en vez de botar el sitio.
RUN nginx -t
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=4s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:8080/nginx-salud || exit 1
