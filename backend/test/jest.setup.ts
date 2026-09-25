/**
 * Corre ANTES de que Jest cargue cualquier import del archivo de test — el
 * único momento en que fijar `process.env.DATA_DIR` sirve de algo, porque
 * `PlanStore`/`ProgramaDiarioStore` computan `RAIZ` una sola vez al cargar
 * el módulo. Sin esto, los tests que ejercitan el fallback de archivo
 * escribirían en el `.data/` real del proyecto.
 */
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

process.env.DATA_DIR = mkdtempSync(join(tmpdir(), "corpia-test-data-"));
process.env.JWT_SECRET ??= "solo-para-tests-no-usar-en-produccion";
process.env.LOGIN_LIMITE_POR_MINUTO = "10000";
process.env.RECUPERACION_LIMITE_15MIN = "10000";
process.env.RESUMEN_ENVIOS_10MIN ??= "20";
