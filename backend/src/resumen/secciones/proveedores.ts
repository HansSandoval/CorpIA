import { Inject, Injectable } from "@nestjs/common";
import { FUENTE_DATOS, type FuenteDatos } from "../../datos/fuente-datos";
import * as c from "../../datos/calculos";
import { RiegoService } from "../../riego/riego.service";
import { recortar, indicadores } from "../../riego/cumplimiento.logic";
import { MARGEN_CUMPLIMIENTO, type SeccionResumen } from "../../contracts";
import type { ContextoResumen, ProveedorSeccion } from "../seccion";
import { construirSeccionRiego } from "./riego.logic";
import { construirSeccionClima } from "./clima.logic";
import { construirSeccionHeladas } from "./heladas.logic";
import { InformeIccService } from "../../informe-icc/informe-icc.service";
import { diasSemana } from "../../lib/fecha";

/** Semanas de historia que muestra la tendencia del resumen. */
const SEMANAS_TENDENCIA = 8;

@Injectable()
export class SeccionRiego implements ProveedorSeccion {
  readonly id = "riego";
  readonly orden = 10;

  constructor(private readonly riego: RiegoService) {}

  async construir(ctx: ContextoResumen): Promise<SeccionResumen> {
    const [semana, tendencia, largo] = await Promise.all([
      this.riego.comparacionBase(ctx.campoId, ctx.lunes, ctx.domingo),
      this.riego.tendencia(ctx.campoId, SEMANAS_TENDENCIA, ctx.lunes),
      this.riego.riegoLargo(ctx.campoId),
    ]);
    // Solo lo ya cerrado: el resto de la semana en curso no cuenta todavía.
    const evaluada = recortar(semana.base, ctx.lunes, ctx.evaluadoHasta);
    return construirSeccionRiego({
      indicadores: indicadores(evaluada, semana.info),
      tendencia,
      riegoLargoAtrasados: largo
        .filter((l) => l.diasParaProximo != null && l.diasParaProximo < 0)
        .map((l) => ({ bloqueId: l.bloqueId, diasAtraso: -(l.diasParaProximo as number) }))
        .sort((a, b) => b.diasAtraso - a.diasAtraso),
      margenPct: Math.round(MARGEN_CUMPLIMIENTO * 100),
      simulado: semana.simulado || tendencia.some((s) => s.simulado),
      bloquesTotal: semana.info.length,
    });
  }
}

@Injectable()
export class SeccionClima implements ProveedorSeccion {
  readonly id = "clima";
  readonly orden = 20;

  constructor(@Inject(FUENTE_DATOS) private readonly fuente: FuenteDatos) {}

  async construir(ctx: ContextoResumen): Promise<SeccionResumen> {
    const [bloques, clima, eto] = await Promise.all([
      this.fuente.bloques(ctx.campoId),
      this.fuente.clima(ctx.campoId, ctx.lunes, ctx.domingo),
      this.fuente.etoHistorico(ctx.campoId),
    ]);
    const s = c.semanaDatos(ctx.lunes, bloques, clima, [], eto);
    return construirSeccionClima({ dias: s.dias, etoTeorica: s.et0, etoReal: s.et0Real, lluvia: s.lluvia });
  }
}

/** Control de heladas: lo que el ICC activó solo en la semana. No pasa por la planificación. */
@Injectable()
export class SeccionHeladas implements ProveedorSeccion {
  readonly id = "heladas";
  readonly orden = 15;

  constructor(private readonly icc: InformeIccService) {}

  async construir(ctx: ContextoResumen): Promise<SeccionResumen> {
    const { activaciones } = await this.icc.heladas(ctx.campoId, ctx.lunes, ctx.domingo);
    return construirSeccionHeladas({ dias: diasSemana(ctx.lunes), activaciones });
  }
}
