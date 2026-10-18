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
 * Idempotente y NO destructivo (corre en cada arranque de Docker): todo es
 * `upsert`/`skipDuplicates`, jamás `deleteMany`. Borrar `bloques` arrastraría
 * por cascada `plan_bloque_dia`, `programa_diario_bloque` y
 * `riego_largo_override`, y borrar `registro_riego`/`eto_historico_anual`/
 * `ayuda_contextual` pisaría lo que cargó el usuario o ICC PRO. Por eso solo se
 * agrega lo que falta y los campos que vienen del Excel en bloques/plantillas
 * se actualizan; lo ya existente en el resto de las tablas no se toca.
 */
import { PrismaClient } from "@prisma/client";
import { HORAS_ENLACE_ADMIN, asegurarAdminConInvitacion } from "./invitacion-admin";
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
  riego_largo: Record<string, { ultimo: string | null; horas: number | null }>;
}

/** Primer admin (solo si no hay ninguno y está configurado): recibe un enlace de un solo uso, no una clave. */
async function asegurarAdminInicial() {
  const emailAdmin = process.env.ADMIN_INICIAL_EMAIL?.trim().toLowerCase();
  if (!emailAdmin || (await prisma.usuario.count({ where: { rol: "admin", activo: true } })) > 0) return;
  const enlace = await asegurarAdminConInvitacion(prisma, emailAdmin, process.env.ADMIN_INICIAL_NOMBRE ?? "Administrador");
  console.log(
    `
Admin inicial: ${emailAdmin}
Enlace para elegir su contraseña (un solo uso, vale ${HORAS_ENLACE_ADMIN} h):

  ${enlace}
`,
  );
}

async function main() {
  // Se corre en cada arranque de Docker: en una base que YA tiene un campo no se vuelve a sembrar
  // (no se pisan bloques, plantillas ni registros editados). `SEED_FORZAR=true` lo fuerza.
  if (process.env.SEED_FORZAR !== "true" && (await prisma.campo.count()) > 0) {
    console.log("La base ya tiene datos: no se vuelve a sembrar (SEED_FORZAR=true lo fuerza).");
    await asegurarAdminInicial();
    return;
  }

  const data = JSON.parse(
    readFileSync(join(__dirname, "seed-data.json"), "utf-8"),
  ) as Data;

  console.log(`Seed de ${data.meta.fundo}…`);

  // El JSON no pasa por el typecheck: un Excel re-extraído con un script viejo
  // puede venir sin caudal y romper la ventana de caudal del programa diario.
  const sinCaudal = data.bloques.filter((b) => typeof b.caudal_lts_seg !== "number").map((b) => b.codigo);
  if (sinCaudal.length) throw new Error(`seed-data.json: bloques sin caudal_lts_seg: ${sinCaudal.join(", ")}`);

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

  // Plantillas + meses: se buscan por (campo, nombre) y se actualizan; NO se
  // borran (los bloques las referencian).
  const plantillaIdPorClave: Record<string, string> = {};
  for (const [clave, p] of Object.entries(data.plantillas)) {
    const nombre = p.nombre || clave;
    const pl = await prisma.plantillaRiego.upsert({
      where: { campoId_clave: { campoId: campo.id, clave } },
      create: { campoId: campo.id, clave, nombre },
      update: { nombre },
    });
    for (const m of p.meses.filter((m) => mesNum(m.mes))) {
      const valores = {
        estadoFenologico: m.estado_fenologico,
        pctReposicion: m.pct_reposicion ?? 0,
        mmRiegoBase: m.mm_riego_ha ?? 5.34,
        riegosLargos: m.riegos_largos || null,
        observaciones: m.observaciones || null,
      };
      await prisma.plantillaRiegoMes.upsert({
        where: { plantillaId_mes: { plantillaId: pl.id, mes: mesNum(m.mes) } },
        create: { plantillaId: pl.id, mes: mesNum(m.mes), ...valores },
        update: valores,
      });
    }
    plantillaIdPorClave[clave] = pl.id;
  }

  // Ayuda contextual: las observaciones de ORIENTE y PONIENTE por mes.
  for (const zona of ["ORIENTE", "PONIENTE"] as const) {
    const meses = data.plantillas[zona]?.meses ?? [];
    for (const m of meses) {
      const mn = mesNum(m.mes);
      if (!mn) continue;
      // create-if-missing: si el usuario editó el texto, no se pisa.
      await prisma.ayudaContextual.upsert({
        where: { campoId_zona_mes: { campoId: campo.id, zona, mes: mn } },
        create: { campoId: campo.id, zona, mes: mn, texto: m.observaciones || "" },
        update: {},
      });
    }
  }

  // Bloques (+ caudalímetro + registro diario)
  for (const b of data.bloques) {
    const plantillaId = plantillaIdPorClave[b.orientacion === "O" ? "ORIENTE" : "PONIENTE"];
    // upsert: el `id` del bloque se conserva, así los planes/programas que lo
    // referencian (FK con cascade) sobreviven a re-sembrar.
    const datosExcel = {
      plantillaRiegoId: plantillaId,
      sector: b.sector,
      orientacion: b.orientacion === "O" ? "O" : "P",
      horasNormales: b.horas_normales,
      especie: b.especie,
      variedad: b.variedad,
      anioPlantacion: b.anio_plantacion,
      superficieHa: b.superficie_ha,
      precipitacionSistemaMmh: b.pp_sistema_mmh,
      caudalLtsSeg: b.caudal_lts_seg,
    };
    const bloque = await prisma.bloque.upsert({
      where: { campoId_codigo: { campoId: campo.id, codigo: b.codigo } },
      create: {
        campoId: campo.id,
        codigo: b.codigo,
        ...datosExcel,
        riegoLargoActivo: true,
        riegoLargoFrecuenciaDias: 15,
      },
      update: datosExcel,
    });

    const MESES_AB = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
    const caud = MESES_AB.map((ab, i) => ({ mes: i + 1, m3: b.m3_caudalimetro[ab] ?? null })).filter(
      (x) => x.m3 != null,
    );
    if (caud.length) {
      await prisma.caudalimetroMensual.createMany({
        data: caud.map((x) => ({ bloqueId: bloque.id, anio: 2026, mes: x.mes, m3Reales: x.m3! })),
        skipDuplicates: true,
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

    // Último riego largo del Excel: se marca en el registro de ese día (de ahí
    // lo calcula la app: el riego largo más reciente de cada bloque).
    const largo = data.riego_largo[b.codigo];
    if (largo?.ultimo) {
      await prisma.registroRiego.updateMany({
        where: { bloqueId: bloque.id, fecha: new Date(largo.ultimo) },
        data: { esRiegoLargo: true },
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
  if (filasEto.length) await prisma.etoHistoricoAnual.createMany({ data: filasEto, skipDuplicates: true });

  const anioTope = new Date().getUTCFullYear() - 1;
  await prisma.etoPlanConfig.upsert({
    where: { campoId: campo.id },
    create: {
      campoId: campo.id,
      aniosPromedio: [...aniosPresentes]
        .filter((a) => a >= ETO_ANIO_DESDE && a <= anioTope)
        .sort((a, b) => a - b),
    },
    update: {}, // si el usuario ya eligió los años del promedio, se respeta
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

  await asegurarAdminInicial();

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
