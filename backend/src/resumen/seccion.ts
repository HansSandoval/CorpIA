import type { SeccionResumen } from "../contracts";

/**
 * Cada área del negocio (riego, clima y más adelante fertilización,
 * sanidad…) aporta al resumen ejecutivo su propia sección. Para agregar una
 * nueva basta con implementar `ProveedorSeccion` y registrarlo en
 * `ResumenModule` bajo `SECCIONES_RESUMEN`: el panel, el correo y el PDF la
 * dibujan solos a partir del modelo genérico (KPIs, alertas, series, tablas).
 */
export const SECCIONES_RESUMEN = Symbol("SECCIONES_RESUMEN");

export interface ContextoResumen {
  campoId: string;
  /** Semana del resumen (lunes a domingo). */
  lunes: string;
  domingo: string;
  numero: number;
  /** Último día cerrado que se evalúa (ayer, o el domingo si la semana ya terminó). */
  evaluadoHasta: string;
  hoy: string;
}

export interface ProveedorSeccion {
  readonly id: string;
  /** Posición en el resumen (menor = más arriba). */
  readonly orden: number;
  /** null = la sección no aplica a este campo (p. ej. sin módulo contratado). */
  construir(ctx: ContextoResumen): Promise<SeccionResumen | null>;
}
