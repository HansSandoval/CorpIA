/**
 * Superficie pública de la API. Los módulos importan solo de acá.
 * Con VITE_USE_MOCK=true (default) devuelve datos locales; si no, llama al backend.
 */
import { USE_MOCK, demora, http, send, subir } from "./client";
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
  RiegosSemana,
  SemanaDatos,
  FertAjustesInput,
  ResultadoImportacionFert,
  FertAplicacionInput,
  FertProgramaInput,
  Fertilizacion,
  TurnosDatos,
  TurnosRiegoDia,
} from "./types";

export * from "./types";

type Mock = typeof import("./mock");
/**
 * El modo simulado y sus datos (la planilla Excel completa) se bajan recién
 * cuando se usan: la versión publicada no los trae en su paquete principal.
 */
const conMock = <T>(fn: (m: Mock) => T | Promise<T>, ms?: number): Promise<T> =>
  import("./mock").then(async (m) => demora(await fn(m), ms));

export const api = {
  campos(): Promise<Campo[]> {
    return USE_MOCK ? conMock((mock) => mock.mockCampos()) : http("/campos");
  },
  bloques(campoId: string): Promise<Bloque[]> {
    return USE_MOCK ? conMock((mock) => mock.mockBloques(campoId)) : http(`/campos/${campoId}/bloques`);
  },
  plantillas(campoId: string): Promise<Plantilla[]> {
    return USE_MOCK ? conMock((mock) => mock.mockPlantillas(campoId)) : http(`/campos/${campoId}/plantillas`);
  },
  etoHistorico(campoId: string): Promise<EtoHistoricoMes[]> {
    return USE_MOCK ? conMock((mock) => mock.mockEtoHistorico()) : http(`/campos/${campoId}/clima/eto-historico`);
  },
  semana(campoId: string, lunes: string): Promise<SemanaDatos> {
    return USE_MOCK
      ? conMock((mock) => mock.mockSemanaDatos(lunes), 60)
      : http(`/campos/${campoId}/riego/semana`, { lunes });
  },
  climaDiario(campoId: string, desde?: string, hasta?: string): Promise<ClimaDia[]> {
    return USE_MOCK
      ? conMock((mock) => mock.mockClimaDiario(desde, hasta))
      : http(`/campos/${campoId}/clima/diario`, { desde, hasta });
  },
  registroDiario(campoId: string, desde?: string, hasta?: string): Promise<RegistroDia[]> {
    return USE_MOCK
      ? conMock((mock) => mock.mockRegistroDiario(desde, hasta))
      : http(`/campos/${campoId}/riego/registro`, { desde, hasta });
  },
  /** Meses con riego (índice liviano); el detalle se pide mes a mes. */
  registroMeses(campoId: string): Promise<MesRegistro[]> {
    return USE_MOCK ? conMock((mock) => mock.mockRegistroMeses()) : http(`/campos/${campoId}/riego/meses`);
  },
  registroMensual(campoId: string, anio?: number): Promise<RegistroMes[]> {
    return USE_MOCK
      ? conMock((mock) => mock.mockRegistroMensual(anio))
      : http(`/campos/${campoId}/riego/mensual`, { anio });
  },
  riegoLargo(campoId: string): Promise<RiegoLargoBloque[]> {
    return USE_MOCK ? conMock((mock) => mock.mockRiegoLargo(campoId)) : http(`/campos/${campoId}/riego/largo`);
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
      ? conMock((mock) => mock.mockGuardarRiegoLargo(campoId, bloqueId, patch), 0)
      : send("PUT", `/campos/${campoId}/riego/largo`, input);
  },
  resumen(campoId: string, anioMes?: string): Promise<ResumenCampo> {
    return USE_MOCK ? conMock((mock) => mock.mockResumen(anioMes)) : http(`/campos/${campoId}/resumen`, { mes: anioMes });
  },
  /** Plan vs. real — sin `desde`/`hasta`, la semana en curso. Ver `comparacionRiego.ts`. */
  comparacionRiego(campoId: string, desde?: string, hasta?: string): Promise<ComparacionRiego> {
    return USE_MOCK
      ? conMock((mock) => mock.mockComparacionRiego(campoId, desde, hasta))
      : http(`/campos/${campoId}/riego/comparacion`, { desde, hasta });
  },
  /** Cumplimiento semana a semana: `semanas` (1-13) que terminan en la semana de `lunes`. */
  tendenciaRiego(campoId: string, semanas = 8, lunes?: string): Promise<SemanaCumplimiento[]> {
    return USE_MOCK
      ? conMock((mock) => mock.mockTendenciaRiego(campoId, semanas, lunes))
      : http(`/campos/${campoId}/riego/tendencia`, { semanas, lunes });
  },
  /** Informes del ICC ya cargados, del más reciente al más antiguo. */
  cargasIcc(campoId: string): Promise<CargaIcc[]> {
    return USE_MOCK ? conMock((mock) => mock.mockCargasIcc()) : http(`/campos/${campoId}/riego/icc/cargas`);
  },
  /** Sube el informe `.xls` del ICC. Solo administrador y administrador de campo. */
  cargarInformeIcc(campoId: string, archivo: File): Promise<ResultadoCargaIcc> {
    return USE_MOCK
      ? conMock((mock) => demora(null, 500).then(() => mock.mockCargarInformeIcc(archivo.name)), 0)
      : subir(`/campos/${campoId}/riego/icc/cargas`, "archivo", archivo);
  },
  /** Deshace una carga: el riego vuelve a como estaba antes de subirla. */
  deshacerCargaIcc(campoId: string, cargaId: string): Promise<CargaIcc[]> {
    return USE_MOCK
      ? conMock((mock) => mock.mockDeshacerCargaIcc(cargaId))
      : send("DELETE", `/campos/${campoId}/riego/icc/cargas/${cargaId}`);
  },
  /** Detalle del ICC por bloque y día: horas por reloj y contador, cortes y caudal. */
  riegoIccDias(campoId: string, desde: string, hasta: string): Promise<RiegoIccDia[]> {
    return USE_MOCK
      ? conMock((mock) => mock.mockRiegoIccDias(campoId, desde, hasta))
      : http(`/campos/${campoId}/riego/icc/dias`, { desde, hasta });
  },
  /** Control de heladas: activaciones del rango (programas con "HELADA" en el nombre). */
  heladasIcc(campoId: string, desde: string, hasta: string): Promise<ControlHeladas> {
    return USE_MOCK
      ? conMock((mock) => mock.mockHeladasIcc(desde, hasta))
      : http(`/campos/${campoId}/riego/icc/heladas`, { desde, hasta });
  },
  /** Resumen ejecutivo por secciones (riego, clima…). Sin `lunes`, la semana del último día cerrado. */
  resumenEjecutivo(campoId: string, lunes?: string): Promise<ResumenEjecutivo> {
    return USE_MOCK
      ? conMock((mock) => mock.mockResumenEjecutivo(campoId, lunes))
      : http(`/campos/${campoId}/resumen/ejecutivo`, { lunes });
  },
  enviarResumen(campoId: string, input: EnviarResumenInput): Promise<EnviarResumenResultado> {
    return USE_MOCK
      ? conMock((mock) => mock.mockEnviarResumen(), 300)
      : send("POST", `/campos/${campoId}/resumen/ejecutivo/enviar`, input);
  },

  // ----------------------------------------------------------- planificación
  planSemana(campoId: string, lunes: string): Promise<PlanSemana> {
    return USE_MOCK
      ? conMock((mock) => mock.mockPlanSemana(campoId, lunes), 60)
      : http(`/campos/${campoId}/planificacion/semana`, { lunes });
  },
  guardarPlan(campoId: string, input: PlanSemanaInput): Promise<PlanSemana> {
    return USE_MOCK
      ? conMock((mock) => mock.mockGuardarPlan(campoId, input), 0)
      : send("PUT", `/campos/${campoId}/planificacion/semana`, input);
  },
  /** Días por semana de cada bloque la última vez que se planificó así (null = nunca). */
  riegosSemana(campoId: string): Promise<{ riegosSemana: RiegosSemana | null }> {
    return USE_MOCK
      ? conMock((mock) => mock.mockRiegosSemana(campoId))
      : http(`/campos/${campoId}/planificacion/riegos-semana`);
  },
  autoPlan(campoId: string, req: AutoPlanRequest): Promise<AutoPlanResultado> {
    return USE_MOCK
      ? conMock((mock) => mock.mockAutoPlan(campoId, req), 80)
      : send("POST", `/campos/${campoId}/planificacion/semana/auto`, req);
  },
  etoHistoricoEditable(campoId: string): Promise<EtoHistorico> {
    return USE_MOCK
      ? conMock((mock) => mock.mockEtoHistoricoEditable(campoId))
      : http(`/campos/${campoId}/planificacion/eto-historico`);
  },
  guardarEtoHistorico(campoId: string, input: EtoHistoricoInput): Promise<EtoHistorico> {
    return USE_MOCK
      ? conMock((mock) => mock.mockGuardarEtoHistorico(campoId, input), 0)
      : send("PUT", `/campos/${campoId}/planificacion/eto-historico`, input);
  },
  ayudaContextual(campoId: string, mes?: number): Promise<AyudaContextual[]> {
    return USE_MOCK
      ? conMock((mock) => mock.mockAyudaContextual(campoId, mes))
      : http(`/campos/${campoId}/planificacion/ayuda`, { mes });
  },
  guardarAyudaContextual(campoId: string, items: AyudaContextual[]): Promise<AyudaContextual[]> {
    return USE_MOCK
      ? conMock((mock) => mock.mockGuardarAyudaContextual(campoId, items), 0)
      : send("PUT", `/campos/${campoId}/planificacion/ayuda`, items);
  },
  caudalimetro(campoId: string, anio?: number): Promise<CaudalimetroMes[]> {
    return USE_MOCK
      ? conMock((mock) => mock.mockCaudalimetro(campoId, anio))
      : http(`/campos/${campoId}/planificacion/caudalimetro`, { anio });
  },

  // --------------------------------------------------------- programa diario
  programaDiario(campoId: string, fecha: string): Promise<ProgramaDiario> {
    return USE_MOCK
      ? conMock((mock) => mock.mockProgramaDiario(campoId, fecha), 60)
      : http(`/campos/${campoId}/programa-diario`, { fecha });
  },
  guardarProgramaDiario(campoId: string, input: ProgramaDiarioInput): Promise<ProgramaDiario> {
    return USE_MOCK
      ? conMock((mock) => mock.mockGuardarProgramaDiario(campoId, input), 0)
      : send("PUT", `/campos/${campoId}/programa-diario`, input);
  },
  /** Varios días en una sola operación: o se guardan todos, o ninguno. */
  guardarProgramaDias(campoId: string, dias: ProgramaDiarioInput[]): Promise<ProgramaDiario[]> {
    return USE_MOCK
      ? conMock((mock) => mock.mockGuardarProgramaDias(campoId, dias), 0)
      : send("PUT", `/campos/${campoId}/programa-diario/dias`, { dias });
  },
  programaDiarioAuto(campoId: string, req: ProgramaDiarioAutoRequest): Promise<ProgramaDiarioAutoResultado> {
    return USE_MOCK
      ? conMock((mock) => mock.mockProgramaDiarioAuto(campoId, req), 80)
      : send("POST", `/campos/${campoId}/programa-diario/auto`, req);
  },

  // ----------------------------------------------------------- fertilización
  // Solo banco de pruebas por ahora: el backend todavía no tiene estas rutas.
  fertilizacion(campoId: string): Promise<Fertilizacion> {
    return USE_MOCK ? conMock((mock) => mock.mockFertilizacion(campoId), 0) : http(`/campos/${campoId}/fertilizacion`);
  },
  /** Una o varias aplicaciones (agregar todo a la orden va en un solo pedido). */
  guardarAplicacionesFert(campoId: string, inputs: FertAplicacionInput[]): Promise<Fertilizacion> {
    return USE_MOCK
      ? conMock((mock) => mock.mockGuardarAplicacionesFert(campoId, inputs), 0)
      : send("PUT", `/campos/${campoId}/fertilizacion/aplicaciones`, { aplicaciones: inputs });
  },
  quitarAplicacionFert(campoId: string, id: string): Promise<Fertilizacion> {
    return USE_MOCK
      ? conMock((mock) => mock.mockQuitarAplicacionFert(campoId, id), 0)
      : send("DELETE", `/campos/${campoId}/fertilizacion/aplicaciones/${encodeURIComponent(id)}`);
  },
  guardarProgramaFert(campoId: string, input: FertProgramaInput): Promise<Fertilizacion> {
    return USE_MOCK
      ? conMock((mock) => mock.mockGuardarProgramaFert(campoId, input), 0)
      : send("PUT", `/campos/${campoId}/fertilizacion/programa`, input);
  },
  /** Importa el libro de fertilización (.xlsx). Solo administrador y administrador de campo. */
  importarLibroFert(campoId: string, archivo: File): Promise<ResultadoImportacionFert> {
    return USE_MOCK
      ? conMock((mock) => mock.mockImportarLibroFert(campoId), 400)
      : subir(`/campos/${campoId}/fertilizacion/libro`, "archivo", archivo);
  },
  /** Aplicadores, productos o cuentas: la lista completa editada. */
  guardarAjustesFert(campoId: string, input: FertAjustesInput): Promise<Fertilizacion> {
    return USE_MOCK
      ? conMock((mock) => mock.mockGuardarAjustesFert(campoId, input), 0)
      : send("PUT", `/campos/${campoId}/fertilizacion/ajustes`, input);
  },

  // ------------------------------------------------------------------ turnos
  // Se guarda completo en el servidor; por ahora cualquier rol lee y edita.
  turnos(campoId: string): Promise<TurnosDatos> {
    return USE_MOCK ? conMock((mock) => mock.mockTurnos(campoId), 0) : http(`/campos/${campoId}/turnos`);
  },
  /** Guarda todo lo de turnos de una vez (personas, reglas, festivos y lo puesto a mano). */
  guardarTurnos(campoId: string, datos: TurnosDatos): Promise<TurnosDatos> {
    return USE_MOCK
      ? conMock((mock) => mock.mockGuardarTurnos(campoId, datos), 0)
      : send("PUT", `/campos/${campoId}/turnos`, datos);
  },
  /** Riego por día calendario (00:00 → 24:00): la programación diaria guardada o, si no hay, la planificación. */
  riegoTurnos(campoId: string, desde: string, hasta: string): Promise<TurnosRiegoDia[]> {
    return USE_MOCK
      ? conMock((mock) => mock.mockRiegoTurnos(campoId, desde, hasta), 0)
      : http(`/campos/${campoId}/turnos/riego`, { desde, hasta });
  },
};

export { USE_MOCK };
