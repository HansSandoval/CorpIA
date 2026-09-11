/**
 * Seed de La Redonda desde `seed-data.json` (la foto del Excel).
 *
 *   npm run db:setup     # crea la base, aplica migraciones y siembra (todo junto)
 *   # o por pasos:
 *   npm run db:migrate   # aplica prisma/migrations a Postgres
 *   npm run seed
 *
 * Puebla: campo, plantillas (ORIENTE/CENTRO/PONIENTE) con sus 12 meses,
 * bloques (con plantilla por orientación), ETo histórico por año + config de
 * promedio, ayuda contextual, clima diario, registro de riego y caudalímetro.
 *
 * Idempotente y seguro de re-correr: el `campo` se hace `upsert` (no falla
 * si ya existe) y solo se reimportan las tablas de REFERENCIA — nunca
 * `plan_semana`/`plan_bloque_dia` (planificación real del usuario),
 * `programa_diario*` ni `usuarios_campos` (cuentas). Reimportar el Excel no
 * debe borrar trabajo real ni accesos.
 */
import { PrismaClient } from "@prisma/client";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const prisma = new PrismaClient();

const MES_NUM: Record<string, number> = {
  Enero: 1, Febrero: 2, Marzo: 3, Abril: 4, Mayo: 5, Junio: 6,
  Julio: 7, Agosto: 8, Septiembre: 9, Octubre: 10, Noviembre: 11, Diciembre: 12,
};
const mesNum = (s: string) => MES_NUM[s.trim()] ?? MES_NUM[s] ?? 0;
const ETO_ANIO_DESDE = 2023;

interface Data {
  meta: { fundo: string };
  bloques: {
    codigo: string; sector: string; orientacion: string; especie: string; variedad: string;
    anio_plantacion: number | null; superficie_ha: number | null;
    pp_sistema_mmh: number; horas_normales: number | null;
    caudal_lts_seg: number;
    m3_caudalimetro: Record<string, number | null>;
  }[];
  plantillas: Record<string, { nombre: string; meses: {
    estado_fenologico: string; mes: string; pct_reposicion: number | null;
    riegos_largos: string; mm_riego_ha: number | null; observaciones: string;
  }[] }>;
  eto_historico_mensual: Record<string, number | string | null>[]; // { mes, "2016".."2025", promedio }
  clima_diario: { et0: Record<string, number | null>; preci: Record<string, number | null> };
  registro_diario: Record<string, Record<string, number>>;
}

async function main() {
  const data = JSON.parse(
    readFileSync(join(__dirname, "seed-data.json"), "utf-8"),
  ) as Data;

  console.log(`Seed de ${data.meta.fundo}…`);

  const codigo = data.meta.fundo
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  // `upsert`, no `create`: reimportar el Excel no debe fallar por unique
  // constraint si el campo ya existe (re-correr el seed debe ser seguro).
  const campo = await prisma.campo.upsert({
    where: { codigo },
    create: { codigo, nombre: data.meta.fundo },
    update: { nombre: data.meta.fundo },
  });

  // Solo se borran/reimportan las tablas de REFERENCIA (lo que sale del
  // Excel), y siempre acotado a `campoId` — nunca `campo.deleteMany()`, que
  // arrastraría en cascada `plan_semana`/`programa_diario`/`usuarios_campos`
  // también (protegidos o no).
  await prisma.$transaction([
    prisma.registroRiego.deleteMany({ where: { bloque: { campoId: campo.id } } }),
    prisma.riegoEvento.deleteMany({ where: { bloque: { campoId: campo.id } } }),
    prisma.caudalimetroMensual.deleteMany({ where: { bloque: { campoId: campo.id } } }),
    prisma.climaDiario.deleteMany({ where: { campoId: campo.id } }),
    prisma.etoHistoricoAnual.deleteMany({ where: { campoId: campo.id } }),
    prisma.etoPlanConfig.deleteMany({ where: { campoId: campo.id } }),
    prisma.ayudaContextual.deleteMany({ where: { campoId: campo.id } }),
    prisma.bloque.deleteMany({ where: { campoId: campo.id } }),
    prisma.plantillaRiegoMes.deleteMany({ where: { plantilla: { campoId: campo.id } } }),
    prisma.plantillaRiego.deleteMany({ where: { campoId: campo.id } }),
  ]);

  // Plantillas + meses
  const plantillaIdPorClave: Record<string, string> = {};
  for (const [clave, p] of Object.entries(data.plantillas)) {
    const pl = await prisma.plantillaRiego.create({
      data: {
        campoId: campo.id,
        nombre: p.nombre || clave,
        meses: {
          create: p.meses
            .filter((m) => mesNum(m.mes))
            .map((m) => ({
              mes: mesNum(m.mes),
              estadoFenologico: m.estado_fenologico,
              pctReposicion: m.pct_reposicion ?? 0,
              mmRiegoBase: m.mm_riego_ha ?? 5.34,
              observaciones: m.observaciones || null,
            })),
        },
      },
    });
    plantillaIdPorClave[clave] = pl.id;
  }

  // Ayuda contextual: las observaciones de ORIENTE y PONIENTE por mes.
  for (const zona of ["ORIENTE", "PONIENTE"] as const) {
    const meses = data.plantillas[zona]?.meses ?? [];
    for (const m of meses) {
      const mn = mesNum(m.mes);
      if (!mn) continue;
      await prisma.ayudaContextual.create({
        data: { campoId: campo.id, zona, mes: mn, texto: m.observaciones || "" },
      });
    }
  }

  // Bloques (+ caudalímetro + registro diario)
  for (const b of data.bloques) {
    const plantillaId = plantillaIdPorClave[b.orientacion === "O" ? "ORIENTE" : "PONIENTE"];
    const bloque = await prisma.bloque.create({
      data: {
        campoId: campo.id,
        plantillaRiegoId: plantillaId,
        codigo: b.codigo,
        especie: b.especie,
        variedad: b.variedad,
        anioPlantacion: b.anio_plantacion,
        superficieHa: b.superficie_ha,
        precipitacionSistemaMmh: b.pp_sistema_mmh,
        caudalLtsSeg: b.caudal_lts_seg,
        riegoLargoActivo: true,
        riegoLargoFrecuenciaDias: 15,
      },
    });

    const MESES_AB = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
    const caud = MESES_AB.map((ab, i) => ({ mes: i + 1, m3: b.m3_caudalimetro[ab] ?? null })).filter(
      (x) => x.m3 != null,
    );
    if (caud.length) {
      await prisma.caudalimetroMensual.createMany({
        data: caud.map((x) => ({ bloqueId: bloque.id, anio: 2026, mes: x.mes, m3Reales: x.m3! })),
      });
    }

    const dias = Object.entries(data.registro_diario[b.codigo] ?? {});
    if (dias.length) {
      await prisma.registroRiego.createMany({
        data: dias.map(([fecha, horas]) => ({
          bloqueId: bloque.id,
          fecha: new Date(fecha),
          horasRiego: horas,
          fuente: "manual" as const,
        })),
        skipDuplicates: true,
      });
    }
  }

  // ETo histórico por año (todas las columnas de año del Excel).
  const filasEto: { campoId: string; anio: number; mes: number; etoMm: number }[] = [];
  const aniosPresentes = new Set<number>();
  for (const row of data.eto_historico_mensual) {
    const mn = mesNum(String(row.mes));
    if (!mn) continue;
    for (const [k, v] of Object.entries(row)) {
      if (k === "mes" || k === "promedio") continue;
      const anio = Number(k);
      if (!Number.isFinite(anio) || typeof v !== "number") continue;
      filasEto.push({ campoId: campo.id, anio, mes: mn, etoMm: v });
      aniosPresentes.add(anio);
    }
  }
  if (filasEto.length) await prisma.etoHistoricoAnual.createMany({ data: filasEto });

  const anioTope = new Date().getUTCFullYear() - 1;
  await prisma.etoPlanConfig.create({
    data: {
      campoId: campo.id,
      aniosPromedio: [...aniosPresentes]
        .filter((a) => a >= ETO_ANIO_DESDE && a <= anioTope)
        .sort((a, b) => a - b),
    },
  });

  // Clima diario (ETo de la estación; 0 = no registrado -> se omite)
  const fechas = Object.keys(data.clima_diario.et0).sort();
  await prisma.climaDiario.createMany({
    data: fechas
      .filter((f) => data.clima_diario.et0[f])
      .map((f) => ({
        campoId: campo.id,
        fecha: new Date(f),
        eto: data.clima_diario.et0[f]!,
        precipitacionMm: data.clima_diario.preci[f] ?? null,
        fuente: "manual" as const,
      })),
    skipDuplicates: true,
  });

  const [nBloques, nMeses, nClima, nEto, nAyuda] = await Promise.all([
    prisma.bloque.count(),
    prisma.plantillaRiegoMes.count(),
    prisma.climaDiario.count(),
    prisma.etoHistoricoAnual.count(),
    prisma.ayudaContextual.count(),
  ]);
  console.log(
    `OK — ${nBloques} bloques, ${nMeses} filas de plantilla, ${nClima} días de clima, ` +
      `${nEto} valores de ETo histórico, ${nAyuda} textos de ayuda.`,
  );
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
