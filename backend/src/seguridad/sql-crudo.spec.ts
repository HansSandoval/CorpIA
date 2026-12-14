/**
 * Guardia contra inyección SQL: el código de la API solo habla con la base a través de Prisma
 * (consultas parametrizadas). La única SQL escrita a mano permitida es una plantilla etiquetada
 * (`$queryRaw\`...${valor}...\``), donde cada `${}` viaja como PARÁMETRO, nunca pegado al texto.
 *
 * Esta prueba falla si alguien agrega las vías que sí permiten inyección:
 *   - `$queryRawUnsafe` / `$executeRawUnsafe` (aceptan texto ya armado),
 *   - `Prisma.raw(...)` (pega texto sin parámetros),
 *   - `$queryRaw(...)` / `$executeRaw(...)` llamados como función con un texto armado,
 *   - concatenar texto para armar SQL.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const RAIZ = join(__dirname, "..", "..");
const CARPETAS = ["src", "scripts", "prisma"];

function archivos(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const ruta = join(dir, n);
    if (n === "node_modules" || n === "dist") return [];
    return statSync(ruta).isDirectory() ? archivos(ruta) : [ruta];
  });
}

const FUENTES = CARPETAS.flatMap((c) => archivos(join(RAIZ, c)))
  .filter((r) => /\.(ts|mjs|js)$/.test(r))
  .filter((r) => !/\.spec\.ts$/.test(r)) // este mismo archivo y las pruebas nombran lo prohibido
  .filter((r) => !/prueba-carga\.mjs$/.test(r)); // script de pruebas: `-e` de node con SQL fijo, sin datos de usuario

const contenido = (r: string) => readFileSync(r, "utf8");
const rel = (r: string) => r.slice(RAIZ.length + 1).replace(/\\/g, "/");

describe("SQL escrita a mano", () => {
  it("hay archivos que revisar", () => {
    expect(FUENTES.length).toBeGreaterThan(40);
  });

  it("nadie usa las variantes inseguras (Unsafe, Prisma.raw)", () => {
    const malos = FUENTES.filter((r) => /\$(queryRaw|executeRaw)Unsafe|Prisma\.raw\s*\(/.test(contenido(r))).map(rel);
    expect(malos).toEqual([]);
  });

  it("$queryRaw / $executeRaw solo se usan como plantilla etiquetada (parametrizada)", () => {
    const malos: string[] = [];
    for (const r of FUENTES) {
      const texto = contenido(r);
      // `$queryRaw(` o `$executeRaw(` con paréntesis = texto armado aparte
      if (/\$(queryRaw|executeRaw)\s*\(/.test(texto)) malos.push(rel(r));
    }
    expect(malos).toEqual([]);
  });

  it("las plantillas etiquetadas existentes son las esperadas (si agregas una, revísala y súmala acá)", () => {
    const usos: string[] = [];
    for (const r of FUENTES) {
      for (const m of contenido(r).matchAll(/\$(queryRaw|executeRaw)\s*`([^`]*)`/g)) usos.push(`${rel(r)} :: ${m[2].replace(/\s+/g, " ").trim()}`);
    }
    expect(usos.sort()).toEqual(
      [
        "src/fertilizacion/fertilizacion.service.ts :: SELECT pg_advisory_xact_lock(hashtext('fertilizacion'), hashtext(${campo}))",
        "src/informe-icc/informe-icc.service.ts :: SELECT pg_advisory_xact_lock(hashtext('icc_carga'), hashtext(${campo}))",
        "src/lib/persistencia.ts :: SELECT 1",
        "src/planificacion/plan-store.ts :: SELECT pg_advisory_xact_lock(hashtext(${campoUuid}), hashtext(${lunes}))",
        "src/programa-diario/programa-diario.store.ts :: SELECT pg_advisory_xact_lock(hashtext('programa_diario'), hashtext(${clave}))",
        "src/salud/salud.controller.ts :: SELECT 1",
        "src/turnos/turnos.service.ts :: SELECT pg_advisory_xact_lock(hashtext('turnos'), hashtext(${campo}))",
        "src/turnos/turnos.service.ts :: DELETE FROM turnos_campo_historial h USING (SELECT id, row_number() OVER (ORDER BY guardado_en DESC) AS n, row_number() OVER (PARTITION BY (guardado_en AT TIME ZONE 'America/Santiago')::date ORDER BY guardado_en DESC) AS del_dia FROM turnos_campo_historial WHERE campo_id = ${campo}::uuid) v WHERE h.id = v.id AND v.n > ${VERSIONES_RECIENTES} AND v.del_dia > 1",
      ].sort(),
    );
  });

  it("ninguna plantilla SQL interpola con concatenación (+) ni arma texto dentro del ${}", () => {
    const malos: string[] = [];
    for (const r of FUENTES) {
      for (const m of contenido(r).matchAll(/\$(queryRaw|executeRaw)\s*`([^`]*)`/g)) {
        for (const interp of m[2].matchAll(/\$\{([^}]*)\}/g)) {
          if (/[+`'"]/.test(interp[1])) malos.push(`${rel(r)} :: \${${interp[1]}}`);
        }
      }
    }
    expect(malos).toEqual([]);
  });

  it("las migraciones no ejecutan SQL dinámico (EXECUTE)", () => {
    const migraciones = archivos(join(RAIZ, "prisma", "migrations")).filter((r) => r.endsWith(".sql"));
    const malos = migraciones.filter((r) => /\bEXECUTE\s+(format|'|")/i.test(readFileSync(r, "utf8"))).map(rel);
    expect(malos).toEqual([]);
  });
});
