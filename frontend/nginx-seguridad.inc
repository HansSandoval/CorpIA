# Cabeceras de seguridad de las páginas y archivos del frontend.
# (Se incluye en cada `location` que las necesita: en nginx, un `add_header` dentro de un
# `location` reemplaza a los del nivel superior, así que no pueden ir solo en `server`.)
add_header X-Content-Type-Options "nosniff" always;
add_header X-Frame-Options "DENY" always;
add_header Referrer-Policy "strict-origin-when-cross-origin" always;
add_header Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=()" always;
# La app usa estilos en línea y las fuentes de Google; todo lo demás es del mismo origen.
add_header Content-Security-Policy "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'" always;
