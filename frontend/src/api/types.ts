/**
 * Contrato de la API. El backend debe devolver exactamente estas formas.
 * Mientras no exista, `api/mock.ts` las arma desde `src/data`.
 */

// ------------------------------------------------------------------------- auth
// Mismas formas que backend/src/contracts (sección auth).

export type RolUsuario = "admin" | "general" | "admin_campo" | "auditor";

export const ROL_ETIQUETA: Record<RolUsuario, string> = {
  admin: "Administrador",
  general: "General",
  admin_campo: "Administrador de campo",
  auditor: "Auditor",
};

export const ROL_DESCRIPCION: Record<RolUsuario, string> = {
  admin: "Edita todo y administra usuarios.",
  general: "Ve y edita todos los campos.",
  admin_campo: "Ve todos los campos; edita solo los asignados.",
  auditor: "Ve todos los campos; no edita.",
};

export interface UsuarioPublico {
  id: string;
  nombre: string;
  email: string;
  rol: RolUsuario;
  camposAsignados: string[];
  debeCambiarPassword: boolean;
}

export interface LoginResultado {
  expiraEn: string;
  usuario: UsuarioPublico;
}

export interface UsuarioAdmin extends UsuarioPublico {
  activo: boolean;
  bloqueado: boolean;
  ultimoAcceso: string | null;
  creadoEn: string;
}

/**
 * Respuesta al crear una cuenta o restablecer su clave: la persona recibe por correo un enlace de
 * un solo uso para elegir SU contraseña. Si el correo no salió, el enlace viene acá (una vez).
 */
export interface UsuarioConInvitacion extends UsuarioAdmin {
  correoEnviado: boolean;
  enlaceInvitacion?: string;
  horasEnlace: number;
}

export interface UsuarioCrearInput {
  nombre: string;
  email: string;
  rol: RolUsuario;
  camposAsignados?: string[];
}

export interface UsuarioEditarInput {
  nombre?: string;
  email?: string;
  rol?: RolUsuario;
  camposAsignados?: string[];
  activo?: boolean;
}

export interface EntradaAuditoria {
  id: string;
  fecha: string;
  usuario: string | null;
  accion: string;
  campo: string | null;
  detalle: unknown;
  ip: string | null;
}

/** Los sectores de riego, en el orden en que se muestran — fijos, no vienen de datos. "Clonal" va al final. */
export const SECTORES = ["600", "625", "650", "675", "700", "725", "750", "Clonal"];

/** Zona de la plantilla de reposición de un bloque; null = no tiene (sector Clonal). */
export const zonaDe = (b: { orientacion: "O" | "P" | null }): "ORIENTE" | "PONIENTE" | null =>
  b.orientacion === "O" ? "ORIENTE" : b.orientacion === "P" ? "PONIENTE" : null;

export interface Campo {
  id: string;
  nombre: string;
  cuenta?: string;
}

export interface Bloque {
  id: string;
  codigo: string;
  campoId: string;
  sector: string;
  /** null en el sector Clonal: no es huerto de paltos, no tiene plantilla de reposición. */
  orientacion: "O" | "P" | null;
  especie: string;
  variedad: string;
  anioPlantacion: number | null;
  superficieHa: number | null;
  ppSistemaMmh: number;
  horasNormales: number | null;
  /** mm que aporta un riego estándar del bloque = pp_sistema × horas_normales */
  mmPorRiego: number;
  /** Caudal del bloque abierto (BD col "litros por segundo"). Usado por la
   * programación diaria para no salirse de la ventana de caudal del sistema. */
  caudalLs: number;
}

/** Referencia agronómica: cuántos riegos toca al mes según el estado del cultivo. */
export interface PlantillaMes {
  mes: string;
  mesNum: number;
  estadoFenologico: string;
  pctReposicion: number;
  mmRiego: number;
  riegosLargos: string;
  etoHistorico: number;
}
export interface Plantilla {
  id: string; // ORIENTE | CENTRO | PONIENTE
  campoId: string;
  nombre: string;
  meses: PlantillaMes[];
}

/**
 * Lo que el sistema tiene cargado para una semana — punto de partida del plan.
 * `et0` = teórico (histórico). `et0Real` = medido de verdad (WiseConn/
 * DropControl en Fase 2 — `null` = sin dato aún, "–" en pantalla). El cálculo
 * de reposición usa `et0Real` cuando hay dato ese día, si no cae al teórico.
 */
export interface SemanaDatos {
  lunes: string;
  dias: string[]; // 7 ISO
  et0: (number | null)[]; // 7 — teórico
  et0Real: (number | null)[]; // 7 — medido; null = sin dato aún
  lluvia: (number | null)[]; // 7
  horas: Record<string, (number | null)[]>; // bloqueId -> 7
}

// --------------------------------------------------------------- planificación
// Ver PLANIFICACION_DISEÑO.md §4-§6. Mismas formas que backend/src/contracts.

export type ColorCelda = "rojo" | "amarillo" | "azul" | "verde";
export type OrigenCelda = "auto" | "manual";
export type ModoAuto = "frecuencia" | "historico" | "semanal";

/** Modo "semanal": cuántos días por semana riega cada bloque y cuántos seguidos aguanta sin regar. */
export interface RiegosSemana {
  oriente: number;
  poniente: number;
  maxSecos: number;
  /** Días de cada bloque (id -> 1-7); el que no está lleva los de su zona. */
  bloques?: Record<string, number>;
}

export interface AnotacionCelda {
  color: ColorCelda | null;
  nota: string;
}

export interface ConfigAuto {
  modo: ModoAuto;
  frecuenciaDias: number;
  riegosSemana?: RiegosSemana | null; // usado con modo="semanal"
}

export interface PlanSemana {
  lunes: string;
  dias: string[];
  et0: (number | null)[]; // teórico (histórico)
  et0Real: (number | null)[]; // medido; null = sin dato aún ("–")
  lluvia: (number | null)[];
  horas: Record<string, (number | null)[]>;
  origen: Record<string, (OrigenCelda | null)[]>;
  riegoLargoDia: Record<string, number | null>;
  config: ConfigAuto;
  anotaciones: Record<string, AnotacionCelda>;
  /**
   * Horas de turno manual (personal en planta) por sector, editable entre
   * 8-24. `null` = no se ha escrito a mano ese día — se usa `HORAS_DISPONIBLES_DEFECTO`
   * (8h) para el cálculo de capacidad. Ver `capacidadSector` en `reposicion.ts`.
   */
  horasDisponiblesPorSector: Record<string, (number | null)[]>;
  guardado: boolean;
  /** Versión guardada; se devuelve como `siVersion` al guardar. */
  actualizadoEn?: string;
}

/** `siVersion` cuando al leer todavía no había nada guardado. */
export const SIN_GUARDAR = "sin-guardar";

export interface PlanSemanaInput {
  lunes: string;
  et0: (number | null)[];
  et0Real: (number | null)[];
  lluvia: (number | null)[];
  horas: Record<string, (number | null)[]>;
  origen: Record<string, (OrigenCelda | null)[]>;
  riegoLargoDia: Record<string, number | null>;
  config: ConfigAuto;
  anotaciones: Record<string, AnotacionCelda>;
  horasDisponiblesPorSector: Record<string, (number | null)[]>;
  /** La versión que se leyó (o `SIN_GUARDAR`): si otro guardó después, el servidor responde 409. */
  siVersion?: string;
}

/** Valor por defecto de horas disponibles (turno) cuando nadie lo ha escrito a mano. */
export const HORAS_DISPONIBLES_DEFECTO = 8;

export interface AutoPlanRequest {
  lunes: string;
  modo: ModoAuto;
  frecuenciaDias?: number;
  /** Con modo="semanal". */
  riegosSemana?: RiegosSemana;
  /** Horas de la semana anterior cuando se planifican varias de una vez (lo guardado todavía es lo de antes). */
  horasPrevias?: Record<string, (number | null)[]>;
  desde?: string;
  hasta?: string;
  bloques?: string[];
  horasActuales?: Record<string, (number | null)[]>;
  origenActual?: Record<string, (OrigenCelda | null)[]>;
}

export interface AutoPlanResultado {
  horas: Record<string, (number | null)[]>;
  origen: Record<string, (OrigenCelda | null)[]>;
  riegoLargoDia: Record<string, number | null>;
  conflictos: { bloqueId: string; dia: number }[];
}

export interface EtoHistorico {
  anios: number[];
  aniosPromedio: number[];
  meses: EtoHistoricoMes[];
}

export interface EtoHistoricoInput {
  valores?: { mes: number; anio: number; eto: number | null }[];
  aniosPromedio?: number[];
}

export interface AyudaContextual {
  zona: "ORIENTE" | "PONIENTE";
  mes: number;
  texto: string;
}

export interface CaudalimetroMes {
  bloqueId: string;
  anio: number;
  mes: number;
  m3: number | null;
  mm: number | null;
}

export interface EtoHistoricoMes {
  mes: string;
  mesNum: number;
  porAnio: Record<string, number | null>;
  promedio: number | null;
}

export interface ClimaDia {
  fecha: string;
  eto: number | null;
  precipitacionMm: number | null;
}

export interface RegistroDia {
  fecha: string;
  bloqueId: string;
  horasRiego: number;
}

export interface RegistroMes {
  bloqueId: string;
  anioMes: string;
  horas: number;
  diasRegados: number;
  mmAplicados: number;
  m3Teoricos: number | null;
  m3Reales: number | null;
}

/** Meses con riego registrado — índice para navegar el registro sin traer todo el historial. */
export interface MesRegistro {
  anioMes: string; // YYYY-MM
  bloquesConRiego: number;
  horas: number;
}

export interface RiegoLargoBloque {
  bloqueId: string;
  ultimo: string | null;
  horas: number | null;
  frecuenciaDias: number;
  proximo: string | null;
  diasParaProximo: number | null;
}

// -------------------------------------------------- comparación plan vs. real
// Cruza lo planificado (`PlanSemana.horas`) con lo efectivamente regado
// (registro real — hoy a mano, más adelante también desde el informe .xls del
// ICC o su API). Ver `backend/src/riego/comparacion.logic.ts` — mismo motor,
// duplicación deliberada.

export const MARGEN_CUMPLIMIENTO = 0.06; // ±6%

/**
 * `pendiente` = día con plan que todavía no se puede evaluar (hoy o futuro,
 * sin registro aún). Igual que `sin_plan`, no entra al estado del bloque ni a
 * los indicadores.
 */
export type EstadoCumplimiento = "ok" | "bajo" | "sobre" | "no_regado" | "sin_plan" | "pendiente";

export interface ComparacionCelda {
  bloqueId: string;
  fecha: string; // ISO
  planificado: number; // horas
  regado: number; // horas
  fuente: FuenteRegistro | null; // null si no hay ningún registro ese día
  estado: EstadoCumplimiento;
}

/** `simulado` = riego generado para demostración mientras no llegan datos reales (ver `simulador.logic.ts`). */
export type FuenteRegistro = "manual" | "wiseconn" | "icc_pro" | "simulado";

export interface ResumenBloqueComparacion {
  bloqueId: string;
  dias: ComparacionCelda[];
  planificadoTotal: number;
  regadoTotal: number;
  estado: EstadoCumplimiento; // agregado del rango — el peor estado de sus días con plan
  /** Horas planificadas / regadas solo en días evaluables (con plan y no pendientes). */
  planEvaluado: number;
  regadoEvaluado: number;
  /** (regadoEvaluado − planEvaluado) / planEvaluado, en %; null sin días evaluables. */
  desviacionPct: number | null;
  /** Horas regadas en días sin plan (riego fuera de programa). */
  regadoFueraDePlan: number;
}

export interface ComparacionRiego {
  desde: string;
  hasta: string;
  margen: number;
  bloques: ResumenBloqueComparacion[];
  /** Indicadores agregados del rango (campo, sectores, bloques críticos). */
  indicadores: IndicadoresCumplimiento;
  /** true si alguna celda usa riego simulado. */
  simulado: boolean;
}

// ------------------------------------------------------ indicadores de riego

export type Semaforo = "ok" | "atencion" | "critico" | "sin_datos";

/** Umbrales del semáforo de cumplimiento (% de días-bloque dentro de ±margen). */
export const UMBRAL_CUMPLIMIENTO_OK = 90;
export const UMBRAL_CUMPLIMIENTO_ATENCION = 75;

export interface IndicadoresBase {
  /** Días-bloque con plan ya evaluables (no pendientes). */
  diasEvaluados: number;
  diasOk: number;
  /** diasOk / diasEvaluados, %; null sin días evaluables. */
  cumplimientoPct: number | null;
  horasPlan: number;
  horasRegadas: number;
  /** Desviación neta del agua aplicada vs. planificada, %. */
  desviacionPct: number | null;
  diasNoRegados: number;
  diasBajo: number;
  diasSobre: number;
  semaforo: Semaforo;
}

export interface SectorCumplimiento extends IndicadoresBase {
  sector: string;
  bloques: number;
}

export interface BloqueCritico {
  bloqueId: string;
  sector: string;
  estado: EstadoCumplimiento;
  desviacionPct: number | null;
  diasNoRegados: number;
  diasFuera: number; // días fuera de ±margen (bajo + sobre)
  horasPlan: number;
  horasRegadas: number;
}

export interface IndicadoresCumplimiento extends IndicadoresBase {
  mmPlan: number;
  mmRegados: number;
  m3Plan: number;
  m3Regados: number;
  horasFueraDePlan: number;
  diasPendientes: number;
  /** Bloques por estado agregado del rango. */
  bloquesPorEstado: Record<EstadoCumplimiento, number>;
  porSector: SectorCumplimiento[];
  /** Bloques con problemas, del más grave al menos grave. */
  criticos: BloqueCritico[];
}

export interface SemanaCumplimiento extends IndicadoresBase {
  lunes: string;
  numero: number;
  simulado: boolean;
}

// ---------------------------------------------------------- resumen ejecutivo
// Se arma por secciones independientes (riego, clima… y más adelante
// fertilización u otras). Cada sección entrega un modelo genérico (KPIs,
// alertas, series, tablas) que el panel, el correo y el PDF saben dibujar sin
// conocer la sección; `datos` lleva lo específico para el panel interactivo.

export type TonoReporte = "ok" | "atencion" | "critico" | "neutro";

export interface KpiReporte {
  etiqueta: string;
  valor: string;
  unidad?: string;
  detalle?: string;
  tono?: TonoReporte;
}

export interface SerieReporte {
  titulo: string;
  unidad: string;
  etiquetas: string[];
  valores: (number | null)[];
  /** Línea de referencia (meta). */
  meta?: number;
  /** Segunda serie opcional para comparar (p. ej. plan vs. regado). */
  comparar?: { nombre: string; valores: (number | null)[] };
  nombre?: string;
}

export interface TablaReporte {
  titulo: string;
  columnas: { titulo: string; alinear?: "izq" | "der" }[];
  filas: { celdas: string[]; tono?: TonoReporte }[];
}

export interface SeccionResumen<D = unknown> {
  id: string;
  titulo: string;
  semaforo: Semaforo;
  /** Frase corta con la lectura principal de la sección. */
  titular: string;
  simulado?: boolean;
  kpis: KpiReporte[];
  alertas: string[];
  series: SerieReporte[];
  tablas: TablaReporte[];
  datos?: D;
}

export interface DatosResumenRiego {
  indicadores: IndicadoresCumplimiento;
  tendencia: SemanaCumplimiento[];
  riegoLargoAtrasados: { bloqueId: string; diasAtraso: number }[];
}

export interface ResumenEjecutivo {
  campo: { id: string; nombre: string };
  generadoEn: string; // ISO datetime
  periodo: { lunes: string; desde: string; hasta: string; numero: number; evaluadoHasta: string };
  simulado: boolean;
  secciones: SeccionResumen[];
}

export interface EnviarResumenInput {
  destinatarios: string[];
  lunes?: string;
}

export interface EnviarResumenResultado {
  enviados: number;
  /** false cuando no hay SMTP configurado: el correo quedó solo en el log del servidor. */
  smtpConfigurado: boolean;
}

/**
 * Patch parcial del override manual de un bloque: clave ausente = no la toca,
 * `null` explícito = la borra (vuelve al calculado/default). `proximo` fija
 * la fecha exacta; `frecuenciaDias` cambia el ciclo (default 15 días) con el
 * que se recalcula `próximo = último + frecuencia` mientras no haya un
 * `proximo` fijado.
 */
export interface RiegoLargoInput {
  bloqueId: string;
  proximo?: string | null;
  frecuenciaDias?: number | null;
}

export interface ResumenCampo {
  campoId: string;
  anioMes: string;
  reposicionMes: number | null;
  bloquesConRiego: number;
  bloquesTotal: number;
  demandaMes: number | null;
  m3Mes: number | null;
  ultimoRiegoLargo: { fecha: string; diasAtras: number } | null;
  reposicionPorBloque: {
    bloqueId: string;
    horas: number;
    mmAplicados: number;
    mmMeta: number;
    reposicionPct: number;
  }[];
  temporadaPorBloque: {
    bloqueId: string;
    horas: number;
    mmAplicados: number;
    m3Reales: number | null;
  }[];
}

// ------------------------------------------------------------ programa diario
/**
 * Programación diaria: qué bloque se abre en cada turno de un día concreto,
 * para no salirse de la ventana de caudal del sistema. Un turno tiene a lo
 * más un bloque por sector (una sola válvula abierta por sector a la vez).
 *
 * Los turnos son 24, de una hora, seguidos desde `inicio`. Un bloque se repite
 * tantas horas seguidas como riega. La hora de cada turno se puede cambiar y se
 * guarda con el día (`ProgramaDiarioTurno.horaInicio`). `TURNOS_BASE` son las
 * horas de los días guardados con el formato anterior (`inicio: null`).
 * `VENTANA_INICIO`/`VENTANA_FIN` marcan el horario con personal en planta.
 * Ver PLANIFICACION_DISEÑO.md (programa diario) y CAUDAL_MIN/CAUDAL_MAX abajo.
 */
export const CAUDAL_MIN_LS = 68;
export const CAUDAL_MAX_LS = 82;
export const VENTANA_INICIO = "08:00";
export const VENTANA_FIN = "16:00";
/** Hora a la que parte el riego de un día, salvo que el del día anterior haya pasado de medianoche. */
export const INICIO_DIA = "08:00";
/** Corte del ICC (y de los programas guardados con el formato anterior): de las 17:00 a las 16:59 del día siguiente. */
export const INICIO_JORNADA = "17:00";

export const TURNOS_BASE: readonly string[] = [
  "17:00", "18:00", "19:00", "20:00", "21:00", "22:00", "23:00",
  "00:00", "01:00", "02:00", "03:00", "04:00", "05:00", "06:00", "07:00",
  "08:00", "09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00",
];

export interface ProgramaDiarioTurno {
  orden: number; // posición en el día (0 = primer turno)
  horaInicio: string; // "HH:MM" — editable por turno; los turnos van en orden de hora desde `inicio`
  bloques: string[]; // códigos de bloque, a lo más uno por sector
}

export interface ProgramaDiario {
  fecha: string; // YYYY-MM-DD
  /** Hora en que parten los 24 turnos; null = formato anterior (desde las 17:00 del día antes). */
  inicio: string | null;
  /** Hora a la que queda libre el riego según el día anterior (`INICIO_DIA` si no pasó de medianoche). */
  partida: string;
  turnos: ProgramaDiarioTurno[]; // siempre 24, en orden de hora
  guardado: boolean;
  /** Instructivo editable que va arriba de la tabla (rojo, en el impreso/descargado). */
  nota: string;
  /** Igual que `PlanSemana.actualizadoEn`. */
  actualizadoEn?: string;
}

export interface ProgramaDiarioInput {
  fecha: string;
  /** Igual que `ProgramaDiario.inicio`. Sin él, el día conserva el que tenía. */
  inicio?: string | null;
  /**
   * Una entrada por turno (24), con lo que quedó asignado. `horaInicio` es
   * opcional: sin ella el turno conserva la hora que ya tenía ese día.
   */
  turnos: { orden: number; horaInicio?: string; bloques: string[] }[];
  /** Sin ella, el día conserva la que tenía. */
  nota?: string;
  /** Igual que `PlanSemanaInput.siVersion`. */
  siVersion?: string;
}

/** Texto por defecto de `nota` para un día que todavía no se ha guardado nunca. */
export const NOTA_PROGRAMA_DIARIO_DEFECTO =
  "RETOMAR RIEGOS SUSPENDIDOS DEL IRRINET Y LUEGO CONTINUAR ESTE PROGRAMA. TACHAR BLOQUES A MEDIDA QUE SE VAN REGANDO, SI UN BLOQUE QUEDA ATRASADO REGAR EN EL SIGUIENTE TURNO";

/** `bloquesPorSector`: códigos pendientes por sector, en el orden a asignar. */
export interface ProgramaDiarioAutoRequest {
  fecha: string;
  bloquesPorSector: Record<string, string[]>;
  /** Horas que riega cada bloque ese día; sin ellas, una. */
  horasPorBloque?: Record<string, number>;
  /** Horas de los turnos del día (24, en orden); sin ellas, desde `INICIO_DIA`. */
  horas?: string[];
}

export interface ProgramaDiarioAutoResultado {
  turnos: { orden: number; bloques: string[] }[];
  avisos: string[];
}

// ─────────────────────────────────────────────────────────────────────────────
// Informe de riego del ICC (carga del .xls). Copia de `backend/src/contracts`.
// Las horas de reloj del informe viajan como texto `YYYY-MM-DDTHH:MM:SS`, sin
// zona: son la hora del fundo tal como la escribió el ICC.
// ─────────────────────────────────────────────────────────────────────────────

/** El ICC corta la exportación en esta cantidad de filas: un archivo que la alcanza puede venir incompleto. */
export const TOPE_FILAS_ICC = 10_000;

/** Un informe ya cargado. */
export interface CargaIcc {
  id: string;
  nombreArchivo: string;
  cargadoEn: string; // ISO
  cargadoPor: string | null; // nombre del usuario
  filas: number;
  eventosNuevos: number;
  eventosRepetidos: number;
  desde: string | null; // primer evento del archivo
  hasta: string | null; // último evento del archivo
  topeAlcanzado: boolean;
}

/** Lo que devuelve la subida: el informe más lo que significó para el riego. */
export interface ResultadoCargaIcc extends CargaIcc {
  /** El mismo archivo ya estaba cargado: no se guardó nada nuevo. */
  yaCargado: boolean;
  diasConRiego: number;
  bloquesConRiego: number;
  horasRegadas: number;
  /** Eventos que no se pudieron interpretar o cuyo programa no se reconoce. */
  noClasificados: number;
  /** Eventos de "en espera por falla de comunicación" o con la columna Falla marcada. */
  fallas: number;
  /** Riegos de bloque a los que les falta el inicio o el finalizo. */
  riegosSinCierre: number;
}

/**
 * Una activación del control de heladas: un programa del ICC con "HELADA" en el nombre
 * (o "CH"), que arranca solo. No es riego de un bloque: no entra a la planificación, y se
 * muestra aparte en Riego automatizado y en el resumen.
 */
export interface ActivacionHelada {
  programa: string;
  /** Día al que se carga (el del inicio). */
  jornada: string | null;
  inicio: string | null; // YYYY-MM-DDTHH:MM:SS, hora del fundo
  fin: string | null;
  /** Tiempo de reloj entre inicio y finalizo; el `Agua Restante` de estos programas (99:00:00) no sirve. */
  horas: number | null;
  /** cerrado | sin_cierre (el informe no trae el finalizo) | sin_inicio (empezó antes del informe). */
  cierre: "cerrado" | "sin_cierre" | "sin_inicio";
  caudalM3h: number | null;
  flujoEsperadoM3h: number | null;
}

export interface ControlHeladas {
  desde: string;
  hasta: string;
  activaciones: ActivacionHelada[];
}

/** Riego de un bloque en un día según el ICC, con el detalle que no cabe en el registro. */
export interface RiegoIccDia {
  bloqueId: string; // código
  fecha: string;
  nCiclos: number;
  /** Las horas que cuentan para el cumplimiento (hoy: las de reloj). */
  horasRegadas: number | null;
  horasReloj: number | null;
  horasContador: number | null;
  /** Lo que el equipo tenía cargado al partir. */
  horasProgramadasIcc: number | null;
  /** Minutos que quedaron en el contador al último cierre del día. */
  pendienteMin: number | null;
  cortes: number;
  sinCierre: boolean;
  caudalM3h: number | null;
  /** Flujo esperado según el ICC (viene en 0 en muchos programas). */
  flujoEsperadoM3h: number | null;
  desvCaudalPct: number | null;
  /** Caudal del bloque en CorpIA (L/s × 3,6). */
  caudalBloqueM3h: number | null;
  desvCaudalBloquePct: number | null;
  inicio: string | null;
  fin: string | null;
  observaciones: string | null;
}

// ─────────────────────────────────────────────────────────────────────────────
// Fertilización (fertirriego). Copia de `backend/src/contracts`. Ver docs/FERTILIZACION-DISEÑO.md.
// Regla base: toda aplicación va en un riego del bloque (bloque × día); un riego
// puede ir sin fertilizante.
// ─────────────────────────────────────────────────────────────────────────────
export type FertSector = "adulto" | "clonal";

/** Persona que aplica en la caseta (externa: no es usuario de la app). */
export interface FertAplicador {
  id: string;
  nombre: string;
  /** false = eliminado de la lista; se conserva para no perder el nombre en lo ya registrado. */
  activo: boolean;
}

export interface FertProducto {
  id: string;
  nombre: string;
  /** Unidad en que se aplica y se registra. */
  unidad: "kg" | "L";
  /** Unidad de la dosis del programa de la asesoría. */
  unidadPrograma: "kg/ha" | "L/ha" | "cc/ha";
  /** kg por litro; solo hace falta si la dosis y la aplicación van en unidades distintas (kg ↔ L). */
  densidad: number | null;
  /** Tamaño del saco si se entrega en sacos. */
  sacoKg: number | null;
  /** Lo mínimo que se mide en terreno, en `unidad`. */
  paso: number;
  /** Tope por riego en kg/ha por cada mm de riego (nitrato de potasio). */
  topeKgHaMm: number | null;
  /** En cuántos riegos se reparte la dosis del mes (sin tope). */
  riegos: number;
  /** No va en el mismo estanque que otros productos. */
  estanqueAparte: boolean;
  /** Precio por `unidad`; todavía no se usa. */
  precio: number | null;
  /** false = eliminado; se conserva para no perder el nombre en lo ya registrado. */
  activo: boolean;
}

export interface FertAplicacion {
  id: string;
  bloqueId: string;
  productoId: string;
  /** Mes del programa al que se carga (YYYY-MM). */
  mes: string;
  /** Día del riego en que va; null si el libro no traía una fecha legible. */
  fecha: string | null;
  /** Lo indicado en la orden, en la unidad del producto. */
  dosis: number | null;
  /** Lo aplicado; null = está en la orden y todavía no se aplica. */
  real: number | null;
  aplicadorId: string | null;
  origen: "libro" | "app";
  /** ¿El ICC registra riego del bloque ese día (±1)? null = fuera del periodo cargado. */
  riegoIcc: boolean | null;
  /** Lo que estaba escrito en el libro cuando no era un número o una fecha. */
  textoLibro?: string;
}

export interface Fertilizacion {
  temporada: string;
  meses: string[];
  productos: FertProducto[];
  aplicadores: FertAplicador[];
  /** Dosis por hectárea: sector → mes → producto. */
  programa: Record<FertSector, Record<string, Record<string, number>>>;
  /** Por bloque: cuenta contable (editable), ha y mm/riego según el libro. */
  libro: Record<string, { cuenta: number | null; ha: number; mm: number }>;
  /** Bloques cuya cuenta en las hojas de producto del libro no es la de su hoja BD. */
  cuentasHoja: Record<string, number>;
  icc: { desde: string; hasta: string };
  aplicaciones: FertAplicacion[];
}

export interface FertAplicacionInput {
  bloqueId: string;
  productoId: string;
  fecha: string;
  dosis: number;
  real: number | null;
  aplicadorId: string | null;
}

export interface FertProgramaInput {
  sector: FertSector;
  mes: string;
  productoId: string;
  dosis: number | null;
}

/** Listas que se editan completas desde «ajustes». */
export type FertAjustesInput =
  | { aplicadores: FertAplicador[] }
  | { productos: FertProducto[] }
  | { cuentas: Record<string, number | null> };

/** Lo que deja una importación del libro de fertilización (.xlsx). */
export interface ResultadoImportacionFert {
  /** Aplicaciones con real leídas de las hojas de producto. */
  aplicaciones: number;
  /** Dosis del programa (sector × mes × producto) escritas. */
  dosis: number;
  productos: number;
  aplicadores: number;
  /** Bloques del libro que no existen en el campo: sus datos no se importan. */
  sinBloque: string[];
  datos: Fertilizacion;
}

// ─────────────────────────────────────────────────────────────────────────────
// Turnos del personal de riego (caseteros). Solo banco de pruebas por ahora.
// Reglas pactadas en el acuerdo «Turnos de riego — acuerdo de funcionamiento».
// El día de turnos va de las 22:00 del día anterior a las 22:00: primero su
// noche, después la jornada / turno día y después la tarde.
// ─────────────────────────────────────────────────────────────────────────────

export type TipoTurno = "noche" | "dia" | "tarde";

export interface TurnosAusencia {
  desde: string; // YYYY-MM-DD
  hasta: string;
  motivo: string;
}

export interface TurnosPersona {
  id: string;
  nombre: string;
  /** Casetero: entra a la rotación de turnos. Los demás solo llevan horas extra a mano. */
  rotacion: boolean;
  /** Fechas de ingreso / salida (null = sin límite). */
  desde: string | null;
  hasta: string | null;
  /** % AFP + Fonasa como fracción (0,1816). */
  afp: number;
  /** $ de movilización por turno. */
  movTurno: number;
  /** $ fijo de movilización en un mes con turnos. */
  movTurnoFijo: number;
  /** $ de movilización por control de helada. */
  movHelada: number;
  ausencias: TurnosAusencia[];
}

/** Una versión de las reglas: rige desde `desde` hasta la siguiente versión. */
export interface TurnosReglas {
  desde: string;
  /** Llegada antes del riego para posicionarse (min). Riego que parte antes de jornadaInicio + esto lo cubre la noche. */
  llegadaMin: number;
  jornadaInicio: string;
  jornadaFin: string;
  jornadaFinViernes: string;
  horasJornada: number;
  horasJornadaViernes: number;
  diaInicio: string;
  diaFin: string;
  horasDia: number;
  tardeInicio: string;
  tardeFin: string;
  horasTarde: number;
  /** La noche del día D parte a `tardeFin` de D y termina a esta hora de D+1. */
  nocheFin: string;
  horasNoche: number;
  /** Bono de turno día de fin de semana o festivo, tarde de fin de semana o festivo y noche (columna «turno 12.000»). */
  bonoCompleto: number;
  /** Bono de la tarde en día hábil (columna «turno 5.500»). */
  bonoTardeHabil: number;
  maxHeDia: number;
  baseSemanal: number;
  descansoMinHoras: number;
  domingosLibres: number;
  colacion: number;
  movDiaNormal: number;
  /** Minutos de riego que se aceptan fuera de un turno sin poner otro (antes de las 08:30, después de la jornada o de las 22:00). */
  toleranciaMin?: number;
  /** Noches seguidas como máximo para una misma persona. */
  maxNochesSeguidas?: number;
  /** Semanas seguidas con noches como máximo para una misma persona. */
  maxSemanasNoche?: number;
  /** Días que una persona puede trabajar en una semana de lunes a domingo. */
  maxDiasSemana?: number;
}

export interface TurnosFestivo {
  fecha: string;
  nombre: string;
}

/** Riego de un día puesto a mano (minutos desde las 00:00 del día, entre 0 y 1440). */
export interface TurnosRiegoManual {
  inicio: number;
  fin: number;
}

/** Horas extra de una persona en un día, puestas a mano (null = vacío a propósito). Los turnos salen de quién hace cada turno. */
export interface TurnosCeldaManual {
  he?: number | null;
}

export type CampoPagoTurnos =
  | "CO" | "CP" | "CT" | "CU" | "CV" | "CW" | "CY"
  | "DB" | "DC" | "DD" | "DE" | "DF" | "DG" | "DH" | "DI" | "DJ" | "DK" | "DN";

export interface TurnosCambio {
  en: string; // ISO
  por: string;
  que: string;
}

export interface TurnosDatos {
  personas: TurnosPersona[];
  reglas: TurnosReglas[];
  festivos: TurnosFestivo[];
  /** Por fecha: riego puesto a mano (null = sin riego ese día). */
  riego: Record<string, TurnosRiegoManual | null>;
  /** Por fecha y turno: personas puestas a mano ([] = ese turno no va). */
  turnos: Record<string, Partial<Record<TipoTurno, string[]>>>;
  /** `${personaId}|${fecha}` → valores a mano. */
  celdas: Record<string, TurnosCeldaManual>;
  /** Semanas entregadas en PDF: por fecha, quién hace cada turno tal como se entregó. Lo calculado ya no las cambia. */
  publicado?: Record<string, Record<TipoTurno, string[]>>;
  /**
   * La propuesta automática tal como estaba al último cambio a mano: el cálculo
   * prefiere a esas mismas personas (si siguen cumpliendo las reglas) para que
   * un cambio no reordene el resto del mes.
   */
  propuesta?: Record<string, Partial<Record<TipoTurno, string[]>>>;
  /** `${YYYY-MM}` → personaId → campo → valor a mano. */
  pago: Record<string, Record<string, Partial<Record<CampoPagoTurnos, number | string | null>>>>;
  cambios: TurnosCambio[];
  /** Versión guardada: se devuelve tal cual al guardar; si otro guardó después, el servidor responde 409. */
  version?: string;
}

/** Riego que la app lee de la programación diaria, por día calendario (minutos desde las 00:00 del día). */
export interface TurnosRiegoDia {
  fecha: string;
  tramos: [number, number][];
  /** programación diaria guardada, el automático armado con la planificación, o estimado (solo banco de pruebas). */
  origen: "programa" | "planificacion" | "estimado";
}
