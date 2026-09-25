/**
 * Formas del cliente REST de ICC PRO. Ver `referencia/ICC-PRO-REST-API-5.2.pdf`.
 */

/**
 * Credenciales de un campo para ICC PRO — hoy se pasan explícitas a cada
 * método (el cliente HTTP no sabe de Postgres ni de `integraciones_campo`).
 * `baseUrl` es on-premise, ej. `http://192.168.1.50/iccpro` (sin `/` final) —
 * NO es un endpoint en la nube, ver ARQUITECTURA §8.3.
 */
export interface IccProCredenciales {
  baseUrl: string;
  clientId: string;
  clientSecret: string;
  usuario: string;
  password: string;
}

/** `/api/valves` — lista simple, sin GIS. */
export interface IccProValvula {
  id: number;
  nombre: string;
  descripcion: string | null;
}

/** Un punto (`Id` de válvula + su acumulado) de `/api/accumulation/valves`, aplanado a resolución diaria. */
export interface IccProAccumulacionDia {
  fecha: string; // ISO YYYY-MM-DD
  valvulaId: number;
  aguaVolumenLitros: number;
  aguaTiempoSegundos: number;
}
