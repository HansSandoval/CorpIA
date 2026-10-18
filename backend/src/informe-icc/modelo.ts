/**
 * Modelo del informe de riego del ICC (Motorola / Mottech) — el `.xls` de tres
 * columnas (`Tiempo Log`, `Evento`, `Falla`) que se baja de la plataforma.
 *
 * Todo este módulo es puro: no conoce Nest ni Prisma. Recibe las filas del
 * informe y devuelve eventos, ciclos y el riego por bloque y día. Es puerto de
 * la app de escritorio `riegos-icc` (Python): las reglas son las mismas y cada
 * archivo dice de qué módulo viene.
 *
 * Tiempos: el informe trae hora de reloj del fundo, sin zona. Se guardan como
 * texto `YYYY-MM-DDTHH:MM:SS` (ordenable tal cual) y nunca pasan por `new
 * Date()` local — el servidor puede estar en otra zona horaria.
 * Duraciones (`Agua Restante`): segundos enteros; llegan a 99:00:00, no son
 * una hora del día.
 */

export type TipoPrograma = "bloque" | "ornamental" | "impulsion" | "helada" | "no_clasificado";

/** `espera` = "esta en espera por falla de comunicacion": no abre ni cierra un riego. */
export type EstadoEvento = "inicio" | "finalizo" | "espera";

export type CierreCiclo = "cerrado" | "sin_cierre" | "sin_inicio";

export type ClaseAnomalia =
  | "reanuncio"
  | "recarga_intra_ciclo"
  | "recarga_entre_ciclos"
  | "delta_negativo"
  | "huerfano";

/** Una fila del informe tal como viene, antes de interpretarla. */
export interface FilaInforme {
  /** Número de fila como se ve en Excel (la 1 es el encabezado). */
  fila: number;
  ts: string | null;
  evento: string;
  falla: string;
}

/** Una fila ya interpretada. Lo que no se entiende queda `no_clasificado`, nunca se descarta. */
export interface EventoIcc {
  fila: number;
  ts: string | null;
  texto: string;
  falla: string;
  /** Nombre crudo del programa, ej. "625 6252O". */
  programa: string | null;
  /** Mayúsculas y espacios colapsados: la clave para emparejar. */
  programaNorm: string | null;
  estado: EstadoEvento | null;
  restanteSeg: number | null;
  caudalM3h: number | null;
  flujoEsperadoM3h: number | null;
  tipo: TipoPrograma;
  bloque: string | null;
  sector: string | null;
  orientacion: string | null;
  /** Por qué quedó sin clasificar, o con qué regla tolerante se clasificó. */
  motivo: string | null;
}

export interface Anomalia {
  clase: ClaseAnomalia;
  programa: string;
  fila: number | null;
  jornada: string | null;
  detalle: string;
}

/** Un riego: del `inicio` a su `finalizo`. Puede quedar abierto por cualquiera de los dos lados. */
export interface CicloIcc {
  programa: string;
  programaNorm: string;
  tipo: TipoPrograma;
  /** Día de la planificación al que pertenece (ver `jornadaDe`). */
  jornada: string | null;
  bloque: string | null;
  sector: string | null;
  orientacion: string | null;
  inicio: string | null;
  fin: string | null;
  filaInicio: number | null;
  filaFin: number | null;
  restanteInicioSeg: number | null;
  restanteFinSeg: number | null;
  cierre: CierreCiclo;
  reanuncios: number;
  caudalM3h: number | null;
  flujoEsperadoM3h: number | null;
  observaciones: string[];
}

/** Bloque (u ornamental) en una jornada: lo que alimenta el registro de riego. */
export interface RiegoDia {
  jornada: string;
  tipo: TipoPrograma;
  /** Código de bloque, o el nombre normalizado del programa si no es un bloque. */
  clave: string;
  sector: string | null;
  orientacion: string | null;
  ciclos: CicloIcc[];
  nCiclos: number;
  /** Diferencia de `Agua Restante`, sumada sobre los ciclos cerrados. null = no se pudo calcular (sin cierre o contador no confiable). */
  horasContador: number | null;
  /** Tiempo de reloj entre inicio y finalizo, sumado sobre los ciclos cerrados. */
  horasReloj: number | null;
  /** Lo que el equipo tenía cargado al partir (`Agua Restante` inicial), sin contar dos veces un riego retomado. */
  horasProgramadasIcc: number | null;
  /** Hay algún ciclo sin `inicio` o sin `finalizo` en la jornada. */
  sinCierre: boolean;
  /** Ciclos que cerraron con agua todavía en el contador. */
  cortes: number;
  /** Todos los ciclos cerrados terminaron en 0 (criterio de la app de escritorio). */
  todosCompletos: boolean | null;
  /** `Agua Restante` del último cierre de la jornada: lo que quedó sin regar. */
  pendienteSeg: number | null;
  /** Caudal medido, ponderado por horas regadas (m³/h). */
  caudalM3h: number | null;
  /** `Flujo Expectativo` del ICC (m³/h). Viene en 0 en muchos programas. */
  flujoEsperadoM3h: number | null;
  /** (caudal − esperado) / esperado, en %. null si el esperado no es > 0. */
  desvCaudalPct: number | null;
  inicio: string | null;
  fin: string | null;
  observaciones: string[];
}

export interface ResultadoInforme {
  eventos: EventoIcc[];
  ciclos: CicloIcc[];
  anomalias: Anomalia[];
  riegos: RiegoDia[];
  /** Eventos que no se pudieron interpretar o cuyo programa no está en el catálogo. */
  noClasificados: EventoIcc[];
  /** Eventos de "en espera por falla de comunicación" o con la columna `Falla` marcada. */
  fallas: EventoIcc[];
}
