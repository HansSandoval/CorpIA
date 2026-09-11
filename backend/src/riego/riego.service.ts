import { Injectable, NotFoundException } from "@nestjs/common";
import { DatosService } from "../datos/datos.service";
import * as m from "../datos/mappers";
import type { RiegoLargoOverrideValor } from "../datos/mappers";
import { PlanStore } from "../planificacion/plan-store";
import type { RegistroDia, RegistroMes, RiegoLargoBloque } from "../contracts";

/**
 * Riego real (registro diario, agregados mensuales, riego largo).
 *
 * Fase 1: todo sale del Excel Registro Riegos.
 * Fase 2: se alimenta del informe `.xls` del ICC (subida de archivo, port de
 * `referencia/python/parser_eventos.py` + `pareador.py`) o de la API de ICC PRO
 * (`/api/accumulation/valves`). Ver ARQUITECTURA §5.
 */
@Injectable()
export class RiegoService {
  constructor(
    private readonly datos: DatosService,
    private readonly store: PlanStore,
  ) {}

  registro(_campoId: string, desde?: string, hasta?: string): RegistroDia[] {
    return m.registroDiario(this.datos.excel, desde, hasta);
  }

  mensual(_campoId: string, anio?: number): RegistroMes[] {
    return m.registroMensual(this.datos.excel, anio);
  }

  async riegoLargo(campoId: string): Promise<RiegoLargoBloque[]> {
    const overrides = await this.store.leerRiegoLargo(campoId);
    return m.riegoLargo(this.datos.excel, overrides);
  }

  /**
   * Aplica un patch parcial al override manual de un bloque (`proximo` y/o
   * `frecuenciaDias` — la clave ausente no se toca, `null` explícito la
   * borra). Ver `PlanStore.guardarRiegoLargo`.
   */
  async guardarRiegoLargo(
    campoId: string,
    bloqueId: string,
    patch: RiegoLargoOverrideValor,
  ): Promise<RiegoLargoBloque[]> {
    // `PlanStore.guardarRiegoLargo` ignoraba en silencio un `bloqueId` que no
    // pertenece al campo (devolvía 200 sin cambiar nada). Se valida acá antes
    // de tocar el store, con 404 explícito.
    const existe = m.bloques(this.datos.excel, campoId).some((b) => b.codigo === bloqueId);
    if (!existe) throw new NotFoundException(`Bloque ${bloqueId} no existe en el campo ${campoId}`);
    await this.store.guardarRiegoLargo(campoId, bloqueId, patch);
    return this.riegoLargo(campoId);
  }
}
