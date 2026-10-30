/**
 * Superficie pública de la API. Los módulos importan solo de acá.
 * Con VITE_USE_MOCK=true (default) devuelve datos locales; si no, llama al backend.
 */
import { USE_MOCK, demora, http, send, subir } from "./client";
import * as mock from "./mock";
import type {
  AutoPlanRequest,
  AutoPlanResultado,
  AyudaContextual,
  Bloque,
  Campo,
  CaudalimetroMes,
  ClimaDia,
  EtoHistorico,
  EtoHistoricoInput,
  EtoHistoricoMes,
  Plantilla,
  PlanSemana,
  PlanSemanaInput,
  ProgramaDiario,
  ProgramaDiarioAutoRequest,
  ProgramaDiarioAutoResultado,
  ProgramaDiarioInput,
  CargaIcc,
  ComparacionRiego,
  ResultadoCargaIcc,
  RiegoIccDia,
  ControlHeladas,
  EnviarResumenInput,
  EnviarResumenResultado,
  ResumenEjecutivo,
  SemanaCumplimiento,
  MesRegistro,
  RegistroDia,
  RegistroMes,
  ResumenCampo,
  RiegoLargoBloque,
  RiegoLargoInput,
  SemanaDatos,
} from "./types";

export * from "./types";

export const api = {
  campos(): Promise<Campo[]> {
    return USE_MOCK ? demora(mock.mockCampos()) : http("/campos");
  },
  bloques(campoId: string): Promise<Bloque[]> {
    return USE_MOCK ? demora(mock.mockBloques(campoId)) : http(`/campos/${campoId}/bloques`);
  },
  plantillas(campoId: string): Promise<Plantilla[]> {
    return USE_MOCK ? demora(mock.mockPlantillas(campoId)) : http(`/campos/${campoId}/plantillas`);
  },
  etoHistorico(campoId: string): Promise<EtoHistoricoMes[]> {
    return USE_MOCK ? demora(mock.mockEtoHistorico()) : http(`/campos/${campoId}/clima/eto-historico`);
  },
  semana(campoId: string, lunes: string): Promise<SemanaDatos> {
    return USE_MOCK
      ? demora(mock.mockSemanaDatos(lunes), 60)
      : http(`/campos/${campoId}/riego/semana`, { lunes });
  },
  climaDiario(campoId: string, desde?: string, hasta?: string): Promise<ClimaDia[]> {
    return USE_MOCK
      ? demora(mock.mockClimaDiario(desde, hasta))
      : http(`/campos/${campoId}/clima/diario`, { desde, hasta });
  },
  registroDiario(campoId: string, desde?: string, hasta?: string): Promise<RegistroDia[]> {
    return USE_MOCK
      ? demora(mock.mockRegistroDiario(desde, hasta))
      : http(`/campos/${campoId}/riego/registro`, { desde, hasta });
  },
  /** Meses con riego (índice liviano); el detalle se pide mes a mes. */
  registroMeses(campoId: string): Promise<MesRegistro[]> {
    return USE_MOCK ? demora(mock.mockRegistroMeses()) : http(`/campos/${campoId}/riego/meses`);
  },
  registroMensual(campoId: string, anio?: number): Promise<RegistroMes[]> {
    return USE_MOCK
      ? demora(mock.mockRegistroMensual(anio))
      : http(`/campos/${campoId}/riego/mensual`, { anio });
  },
  riegoLargo(campoId: string): Promise<RiegoLargoBloque[]> {
    return USE_MOCK ? demora(mock.mockRiegoLargo(campoId)) : http(`/campos/${campoId}/riego/largo`);
  },
  /**
   * Patch parcial del override manual de riego largo de un bloque: clave
   * ausente = no la toca, `null` explícito = la borra. Ver `RiegoLargoInput`.
   */
  guardarRiegoLargo(
    campoId: string,
    bloqueId: string,
    patch: { proximo?: string | null; frecuenciaDias?: number | null },
  ): Promise<RiegoLargoBloque[]> {
    const input: RiegoLargoInput = { bloqueId, ...patch };
    return USE_MOCK
      ? demora(mock.mockGuardarRiegoLargo(campoId, bloqueId, patch), 0)
      : send("PUT", `/campos/${campoId}/riego/largo`, input);
  },
  resumen(campoId: string, anioMes?: string): Promise<ResumenCampo> {
    return USE_MOCK ? demora(mock.mockResumen(anioMes)) : http(`/campos/${campoId}/resumen`, { mes: anioMes });
  },
  /** Plan vs. real — sin `desde`/`hasta`, la semana en curso. Ver `comparacionRiego.ts`. */
  comparacionRiego(campoId: string, desde?: string, hasta?: string): Promise<ComparacionRiego> {
    return USE_MOCK
      ? demora(mock.mockComparacionRiego(campoId, desde, hasta))
      : http(`/campos/${campoId}/riego/comparacion`, { desde, hasta });
  },
  /** Cumplimiento semana a semana: `semanas` (1-13) que terminan en la semana de `lunes`. */
  tendenciaRiego(campoId: string, semanas = 8, lunes?: string): Promise<SemanaCumplimiento[]> {
    return USE_MOCK
      ? demora(mock.mockTendenciaRiego(campoId, semanas, lunes))
      : http(`/campos/${campoId}/riego/tendencia`, { semanas, lunes });
  },
  /** Informes del ICC ya cargados, del más reciente al más antiguo. */
  cargasIcc(campoId: string): Promise<CargaIcc[]> {
    return USE_MOCK ? demora(mock.mockCargasIcc()) : http(`/campos/${campoId}/riego/icc/cargas`);
  },
  /** Sube el informe `.xls` del ICC. Solo administrador y administrador de campo. */
  cargarInformeIcc(campoId: string, archivo: File): Promise<ResultadoCargaIcc> {
    return USE_MOCK
      ? demora(null, 500).then(() => mock.mockCargarInformeIcc(archivo.name))
      : subir(`/campos/${campoId}/riego/icc/cargas`, "archivo", archivo);
  },
  /** Deshace una carga: el riego vuelve a como estaba antes de subirla. */
  deshacerCargaIcc(campoId: string, cargaId: string): Promise<CargaIcc[]> {
    return USE_MOCK
      ? demora(mock.mockDeshacerCargaIcc(cargaId))
      : send("DELETE", `/campos/${campoId}/riego/icc/cargas/${cargaId}`);
  },
  /** Detalle del ICC por bloque y día: horas por reloj y contador, cortes y caudal. */
  riegoIccDias(campoId: string, desde: string, hasta: string): Promise<RiegoIccDia[]> {
    return USE_MOCK
      ? demora(mock.mockRiegoIccDias(campoId, desde, hasta))
      : http(`/campos/${campoId}/riego/icc/dias`, { desde, hasta });
  },
  /** Control de heladas: activaciones del rango (programas con "HELADA" en el nombre). */
  heladasIcc(campoId: string, desde: string, hasta: string): Promise<ControlHeladas> {
    return USE_MOCK
      ? demora(mock.mockHeladasIcc(desde, hasta))
      : http(`/campos/${campoId}/riego/icc/heladas`, { desde, hasta });
  },
  /** Resumen ejecutivo por secciones (riego, clima…). Sin `lunes`, la semana del último día cerrado. */
  resumenEjecutivo(campoId: string, lunes?: string): Promise<ResumenEjecutivo> {
    return USE_MOCK
      ? demora(mock.mockResumenEjecutivo(campoId, lunes))
      : http(`/campos/${campoId}/resumen/ejecutivo`, { lunes });
  },
  enviarResumen(campoId: string, input: EnviarResumenInput): Promise<EnviarResumenResultado> {
    return USE_MOCK
      ? demora(mock.mockEnviarResumen(), 300)
      : send("POST", `/campos/${campoId}/resumen/ejecutivo/enviar`, input);
  },

  // ----------------------------------------------------------- planificación
  planSemana(campoId: string, lunes: string): Promise<PlanSemana> {
    return USE_MOCK
      ? demora(mock.mockPlanSemana(campoId, lunes), 60)
      : http(`/campos/${campoId}/planificacion/semana`, { lunes });
  },
  guardarPlan(campoId: string, input: PlanSemanaInput): Promise<PlanSemana> {
    return USE_MOCK
      ? demora(mock.mockGuardarPlan(campoId, input), 0)
      : send("PUT", `/campos/${campoId}/planificacion/semana`, input);
  },
  autoPlan(campoId: string, req: AutoPlanRequest): Promise<AutoPlanResultado> {
    return USE_MOCK
      ? demora(mock.mockAutoPlan(campoId, req), 80)
      : send("POST", `/campos/${campoId}/planificacion/semana/auto`, req);
  },
  etoHistoricoEditable(campoId: string): Promise<EtoHistorico> {
    return USE_MOCK
      ? demora(mock.mockEtoHistoricoEditable(campoId))
      : http(`/campos/${campoId}/planificacion/eto-historico`);
  },
  guardarEtoHistorico(campoId: string, input: EtoHistoricoInput): Promise<EtoHistorico> {
    return USE_MOCK
      ? demora(mock.mockGuardarEtoHistorico(campoId, input), 0)
      : send("PUT", `/campos/${campoId}/planificacion/eto-historico`, input);
  },
  ayudaContextual(campoId: string, mes?: number): Promise<AyudaContextual[]> {
    return USE_MOCK
      ? demora(mock.mockAyudaContextual(campoId, mes))
      : http(`/campos/${campoId}/planificacion/ayuda`, { mes });
  },
  guardarAyudaContextual(campoId: string, items: AyudaContextual[]): Promise<AyudaContextual[]> {
    return USE_MOCK
      ? demora(mock.mockGuardarAyudaContextual(campoId, items), 0)
      : send("PUT", `/campos/${campoId}/planificacion/ayuda`, items);
  },
  caudalimetro(campoId: string, anio?: number): Promise<CaudalimetroMes[]> {
    return USE_MOCK
      ? demora(mock.mockCaudalimetro(campoId, anio))
      : http(`/campos/${campoId}/planificacion/caudalimetro`, { anio });
  },

  // --------------------------------------------------------- programa diario
  programaDiario(campoId: string, fecha: string): Promise<ProgramaDiario> {
    return USE_MOCK
      ? demora(mock.mockProgramaDiario(campoId, fecha), 60)
      : http(`/campos/${campoId}/programa-diario`, { fecha });
  },
  guardarProgramaDiario(campoId: string, input: ProgramaDiarioInput): Promise<ProgramaDiario> {
    return USE_MOCK
      ? demora(mock.mockGuardarProgramaDiario(campoId, input), 0)
      : send("PUT", `/campos/${campoId}/programa-diario`, input);
  },
  programaDiarioAuto(campoId: string, req: ProgramaDiarioAutoRequest): Promise<ProgramaDiarioAutoResultado> {
    return USE_MOCK
      ? demora(mock.mockProgramaDiarioAuto(campoId, req), 80)
      : send("POST", `/campos/${campoId}/programa-diario/auto`, req);
  },
};

export { USE_MOCK };
