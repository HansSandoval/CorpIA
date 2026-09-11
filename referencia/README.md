# Insumos de referencia

Copias congeladas (2026-08-29) del material que sustenta `ARQUITECTURA_FASE1.md`.
**No son parte del build de CorpIA** — son la fuente para portar lógica y para no
rederivar análisis ya hecho. Los originales viven en otros proyectos de
`…/Proyectos/`.

| Archivo | Qué es | Cómo se usa en Fase 1 |
|---|---|---|
| `riego-dashboard.jsx` | Mockup de diseño (React, ~1850 líneas, estilos inline). | Punto de partida del frontend. Ver `ARQUITECTURA_FASE1 §2`. Bug conocido: `s.hectareas` → `s.ha`. |
| `Registro Riegos - 2026.xlsx` | El Excel que este sistema reemplaza. Hojas `BD`, `Programa riego Paltos LR`, `Registro Riegos`, `Resumen mensual`. | Fuente del seed (bloques, tasas de emisor, tabla mensual de la plantilla). |
| `ICC-PRO-REST-API-5.2.pdf` | Doc oficial de la API REST de ICC PRO (Mottech). | Contexto de la integración ICC PRO (Fase 2). OAuth2 on-premise. |
| `ESPECIFICACION-APP-RIEGOS.md` | Análisis del formato del informe `.xls` del ICC (v1). | Fase 2 (parseo del `.xls`). |
| `TRASPASO-APP-RIEGOS.md` | Corrige y actualiza la spec anterior. **§10 = "errores que no volver a cometer".** | Fase 2. Leer §5 y §10 antes de tocar el parseo. |
| `python/planificacion.py` | Cálculo de aporte (mm), frecuencia y secuencia de próximos riegos. Regla de redondeo del usuario. | **Portar 1:1 a `planificacion.service.ts`** con sus tests. |
| `python/semanal.py` | % de reposición, detección de riego largo, contraste ICC↔WiseConn. | Referencia para el módulo Planificación y para Fase 2. |
| `python/wiseconn.py` | Cliente HTTP de WiseConn/DropControl, verificado contra el swagger real. IDs de medida deterministas. | Portar a `wiseconn.service.ts` en Fase 2. |
| `python/parser_eventos.py`, `pareador.py` | Parseo y pareo de eventos del `.xls` del ICC (9 trampas de formato, consolidación de re-anuncios). | Fase 2. |
| `config/wiseconn.json`, `zonas.json` | Config real de La Redonda (farm 2009): zona de clima, pluviómetro, mapeo zona→bloque. **Nota: WiseConn hoy NO expone riego para este fundo.** | Contexto de la integración. |
| `config/unidades.json` | Los 46 bloques de La Redonda con su tasa de emisor real. | Fuente del seed. |
| `config/ajustes.json` | Umbrales y criterios agronómicos editables (hora de corte, riego largo, cumplimiento). | Referencia. |

Originales:

- `riego-dashboard.jsx`, `ICC-PRO-REST-API-5.2.pdf` → `~/Downloads/`
- `Registro Riegos - 2026.xlsx`, `*-APP-RIEGOS.md` → `../../../Corpora/`
- `python/*`, `config/*` → `../../riegos-corpora/backend/`
