import { Injectable, Logger } from "@nestjs/common";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Fuente de datos TEMPORAL de Fase 1: la foto del Excel
 * `Registro Riegos - 2026.xlsx` (`prisma/seed-data.json`), generada por
 * `referencia/extraccion/extraer_excel.py`.
 *
 * Cuando Postgres esté poblado (ver `prisma/seed.ts`), cada `*.repository.ts`
 * pasa a leer de Prisma y este servicio se retira. Los `*.service.ts` no
 * cambian: hoy llaman acá, mañana llaman al repositorio.
 */

export interface ExcelBloque {
  codigo: string;
  cuenta: string;
  sector: string;
  orientacion: string;
  especie: string;
  variedad: string;
  anio_plantacion: number | null;
  superficie_ha: number | null;
  q_emisor_lh: number | null;
  emisores_pl: number | null;
  pp_sistema_mmh: number;
  horas_normales: number | null;
  mm_por_riego: number;
  m3_caudalimetro: Record<string, number | null>;
  caudal_lts_seg: number;
}

export interface ExcelPlantillaMes {
  estado_fenologico: string;
  mes: string;
  pct_reposicion: number | null;
  riegos_largos: string;
  mm_riego_ha: number | null;
  et_prom_2023_25: number;
  etc: number;
  nro_riegos_mes: number;
  observaciones: string;
}

export interface ExcelData {
  meta: {
    fundo: string;
    generado: string;
    fuente: string;
    rango: [string, string];
    dias_ciclo_riego_largo: number;
  };
  bloques: ExcelBloque[];
  plantillas: Record<"ORIENTE" | "CENTRO" | "PONIENTE", { nombre: string; meses: ExcelPlantillaMes[] }>;
  eto_historico_mensual: { mes: string; [anio: string]: number | string | null }[];
  clima_diario: { et0: Record<string, number | null>; preci: Record<string, number | null> };
  registro_diario: Record<string, Record<string, number>>;
  registro_mensual: Record<string, Record<string, { horas: number; dias: number }>>;
  riego_largo: Record<string, { ultimo: string | null; horas: number | null }>;
}

export const CAMPO_ID = "la-redonda";

export const MES_NUM: Record<string, number> = {
  Enero: 1, Febrero: 2, Marzo: 3, Abril: 4, Mayo: 5, Junio: 6,
  Julio: 7, Agosto: 8, Septiembre: 9, Octubre: 10, Noviembre: 11, Diciembre: 12,
};
export const NUM_MES: Record<number, string> = Object.fromEntries(
  Object.entries(MES_NUM).map(([k, v]) => [v, k]),
);

@Injectable()
export class DatosService {
  private readonly data: ExcelData;

  constructor() {
    const path = join(__dirname, "..", "..", "prisma", "seed-data.json");
    this.data = JSON.parse(readFileSync(path, "utf-8")) as ExcelData;
    // El JSON no pasa por el typecheck: si se re-extrajo el Excel con un script
    // viejo, `caudal_lts_seg` falta y la ventana de caudal del programa diario
    // se rompe en silencio. Mejor fallar al arrancar.
    const sinCaudal = this.data.bloques.filter((b) => typeof b.caudal_lts_seg !== "number").map((b) => b.codigo);
    if (sinCaudal.length) {
      throw new Error(`seed-data.json: ${sinCaudal.length} bloques sin caudal_lts_seg (${sinCaudal.slice(0, 5).join(", ")}…)`);
    }
    new Logger("DatosService").log(
      `Excel cargado: ${this.data.bloques.length} bloques, generado ${this.data.meta.generado}`,
    );
  }

  get excel(): ExcelData {
    return this.data;
  }
}
