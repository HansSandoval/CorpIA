# Pantallas de acceso: tope por IP + mismas cabeceras de proxy que /api/.
limit_req zone=acceso burst=30 nodelay;
limit_req_status 429;
proxy_http_version 1.1;
proxy_set_header Connection "";
proxy_set_header Host $host;
proxy_set_header X-Real-IP $remote_addr;
proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
proxy_set_header X-Forwarded-Proto $esquema;
add_header Cache-Control "no-store" always;
add_header X-Content-Type-Options "nosniff" always;
