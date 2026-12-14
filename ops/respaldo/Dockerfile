# Respaldos de la base: pg_dump diario, verificado, con retención, copia externa cifrada y aviso si falla. Misma versión de cliente que el servidor.
FROM postgres:17-alpine
# gosu no se usa aquí (se arranca como `postgres`) y su Go desactualizado era el único aviso grave de la imagen.
RUN apk upgrade --no-cache \
 && apk add --no-cache tzdata age curl rclone \
 && rm -f /usr/local/bin/gosu
COPY respaldo.sh restaurar.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/respaldo.sh /usr/local/bin/restaurar.sh
# La imagen de Postgres ya trae el usuario `postgres` (sin privilegios del sistema). El volumen
# de respaldos nace con su dueño.
RUN mkdir -p /respaldos && chown postgres:postgres /respaldos
USER postgres
# Sano si el último respaldo tiene menos de 36 horas.
HEALTHCHECK --interval=1h --timeout=10s --start-period=2m --retries=1 \
  CMD [ -n "$(find /respaldos -name 'riego-*.dump' -mmin -2160 2>/dev/null | head -1)" ] || exit 1
CMD ["respaldo.sh"]
