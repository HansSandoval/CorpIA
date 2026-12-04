/**
 * Importar ANTES que `exceljs`. Su versión para navegador trae regenerator-runtime, que al cargar
 * hace `regeneratorRuntime = r`. Dentro de un módulo (modo estricto) esa asignación falla si la
 * variable global no existe, y su plan B es `Function(...)`, que la política de seguridad de
 * producción (CSP sin 'unsafe-eval', `frontend/nginx-seguridad.inc`) bloquea: exceljs no terminaba
 * de cargar y la descarga no ocurría. Con la variable ya declarada la asignación funciona.
 */
const g = globalThis as { regeneratorRuntime?: unknown };
if (!("regeneratorRuntime" in g)) g.regeneratorRuntime = undefined;
