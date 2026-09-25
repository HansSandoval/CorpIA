/**
 * Compara lo que devuelve la app leyendo de Postgres (`FuentePostgres`) contra
 * la foto del Excel (`FuenteExcel`), para todo el período del Excel. Sirve para
 * verificar la migración de lecturas y después de cada re-importación.
 *
 *   npx ts-node scripts/paridad-fuentes.ts
 *
 * Sale con código 1 si hay diferencias de fondo.
 */
import { PrismaService } from "../src/prisma/prisma.service";
import { FuenteExcel } from "../src/datos/fuente-excel";
import { FuentePostgres } from "../src/datos/fuente-postgres";
import * as c from "../src/datos/calculos";
import { diasSemana, lunesDe, sumarDias } from "../src/lib/fecha";

const CAMPO = "la-redonda";
const TOL = 0.011; // redondeos de centésimas (Decimal en la base vs float del Excel)

let diferencias = 0;
const notas: string[] = [];

function comparar(ruta: string, a: unknown, b: unknown): void {
  if (typeof a === "number" && typeof b === "number") {
    if (Math.abs(a - b) > TOL) reportar(ruta, a, b);
    return;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return reportar(`${ruta}.length`, a.length, b.length);
    a.forEach((x, i) => comparar(`${ruta}[${i}]`, x, b[i]));
    return;
  }
  if (a && b && typeof a === "object" && typeof b === "object") {
    const claves = new Set([...Object.keys(a), ...Object.keys(b)]);
    for (const k of claves) comparar(`${ruta}.${k}`, (a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k]);
    return;
  }
  if (a !== b) reportar(ruta, a, b);
}

function reportar(ruta: string, excel: unknown, pg: unknown) {
  diferencias++;
  if (diferencias <= 25) notas.push(`  ${ruta}: excel=${JSON.stringify(excel)} postgres=${JSON.stringify(pg)}`);
}

async function main() {
  const prisma = new PrismaService();
  const x = new FuenteExcel();
  const p = new FuentePostgres(prisma);

  const [bx, bp] = [await x.bloques(CAMPO), await p.bloques(CAMPO)];
  comparar("bloques", bx, bp);
  // El promedio de ETo depende de los años que el usuario eligió en la app
  // (eto_plan_config); el Excel trae 2023-2025 fijo. Se compara con los mismos años.
  const ep = await p.etoHistorico(CAMPO);
  const ex = c.etoHistoricoEditable((await x.etoHistorico(CAMPO)).meses, {}, ep.aniosPromedio);
  const sinEto = (pl: Awaited<ReturnType<typeof x.plantillas>>) =>
    pl.map((q) => ({ ...q, meses: q.meses.map(({ etoHistorico: _e, ...r }) => r) }));
  comparar("plantillas", sinEto(await x.plantillas(CAMPO)), sinEto(await p.plantillas(CAMPO)));
  console.log(`Años del promedio de ETo en la base: ${ep.aniosPromedio.join(", ")}`);
  comparar("etoHistorico", ex, ep);
  comparar("ayudaBase", await x.ayudaBase(CAMPO), await p.ayudaBase(CAMPO));
  comparar("ultimosRiegosLargos", await x.ultimosRiegosLargos(CAMPO), await p.ultimosRiegosLargos(CAMPO));
  comparar("caudalimetro", await x.caudalimetro(CAMPO, 2026), await p.caudalimetro(CAMPO, 2026));
  comparar("mesesConRegistro", await x.mesesConRegistro(CAMPO), await p.mesesConRegistro(CAMPO));

  const [desde, hasta] = x.x.meta.rango;
  comparar("registroDiario", await x.registroDiario(CAMPO, desde, hasta), await p.registroDiario(CAMPO, desde, hasta));
  comparar("registroMensual", await x.registroMensual(CAMPO, desde, hasta), await p.registroMensual(CAMPO, desde, hasta));
  // El Excel trae días sin ETo (con 0); en la base esos días no existen: se comparan solo los días con dato.
  const conDato = (l: { eto: number | null }[]) => l.filter((d) => d.eto != null);
  comparar("clima(con ETo)", conDato(await x.clima(CAMPO, desde, hasta)), conDato(await p.clima(CAMPO, desde, hasta)));

  // Todas las semanas del período: punto de partida de la planificación y último riego previo.
  let semanas = 0;
  for (let lunes = lunesDe(desde); lunes <= hasta; lunes = sumarDias(lunes, 7)) {
    const d = diasSemana(lunes);
    const sx = c.semanaDatos(lunes, bx, await x.clima(CAMPO, d[0], d[6]), await x.registroDiario(CAMPO, d[0], d[6]), ex);
    const sp = c.semanaDatos(lunes, bp, await p.clima(CAMPO, d[0], d[6]), await p.registroDiario(CAMPO, d[0], d[6]), ep);
    comparar(`semana ${lunes}`, sx, sp);
    comparar(`ultimoRiegoPrevio ${lunes}`, await x.ultimoRiegoPrevio(CAMPO, lunes), await p.ultimoRiegoPrevio(CAMPO, lunes));
    semanas++;
  }

  await prisma.$disconnect();
  console.log(`Comparadas ${bx.length} bloques, ${semanas} semanas, registro ${desde} → ${hasta}.`);
  if (diferencias) {
    console.log(`✖ ${diferencias} diferencias:\n${notas.join("\n")}`);
    process.exit(1);
  }
  console.log("✔ Postgres devuelve exactamente lo mismo que el Excel.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
