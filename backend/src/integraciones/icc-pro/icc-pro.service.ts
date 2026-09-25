import { Injectable, Logger, NotImplementedException } from "@nestjs/common";
import type { IccProAccumulacionDia, IccProCredenciales, IccProValvula } from "./icc-pro.types";

/**
 * Cliente REST de ICC PRO (Mottech). Ver `referencia/ICC-PRO-REST-API-5.2.pdf`
 * y ARQUITECTURA §5.2/§5.3.
 *
 * Es on-premise: `http://<host-del-fundo>/iccpro/...`, no es un endpoint en
 * la nube — ver la decisión pendiente de conectividad en §8.3. Mientras esa
 * decisión no esté tomada, este cliente no se llama desde ningún cron; queda
 * listo para probarse a mano en cuanto haya credenciales reales.
 *
 * Auth: OAuth2 password grant (`POST /token`). Token de 2 h + refresh_token.
 * El caché de token es en memoria, por credencial (no por proceso completo) —
 * se pierde al reiniciar, no es grave, el password grant vuelve a pedirlo.
 *
 * `sincronizarRiego()` sigue sin implementar: falta (1) leer credenciales
 * reales desde `integraciones_campo.credenciales_cifradas` — el cifrado en
 * sí todavía no existe (ver comentario del modelo en `schema.prisma`), y (2)
 * el mapeo bloque↔válvula (`Bloque.iccValveId`, no existe todavía). Los
 * métodos de abajo (`listarValvulas`, `accumulacionDiaria`) SÍ son
 * funcionales y son lo que ese método terminará orquestando.
 */

interface TokenCache {
  accessToken: string;
  refreshToken: string;
  expiraEn: number; // epoch ms
}

/** Ver PDF "Accumulations API" — Resolution: 0=todo el período, 1=hora, 2=día, 3=semana, 4=mes, 5=trim, 6=año, 9=custom. */
const RESOLUCION_DIARIA = 2;
/** Renovar el token un poco antes de que venza, no justo al filo (latencia de red + reloj del server). */
const MARGEN_EXPIRACION_MS = 60_000;

@Injectable()
export class IccProService {
  private readonly log = new Logger(IccProService.name);
  private readonly tokens = new Map<string, TokenCache>();

  private claveCache(cred: IccProCredenciales): string {
    return `${cred.baseUrl}|${cred.clientId}|${cred.usuario}`;
  }

  /** Token vigente — reusa el cacheado, lo refresca si venció, o pide uno nuevo (password grant) si no hay refresh_token utilizable. */
  private async token(cred: IccProCredenciales): Promise<string> {
    const clave = this.claveCache(cred);
    const cache = this.tokens.get(clave);
    if (cache && cache.expiraEn > Date.now() + MARGEN_EXPIRACION_MS) return cache.accessToken;

    if (cache) {
      try {
        return await this.pedirToken(cred, {
          grant_type: "refresh_token",
          refresh_token: cache.refreshToken,
          client_id: cred.clientId,
          client_secret: cred.clientSecret,
        });
      } catch (err) {
        this.log.warn(`refresh_token de ICC PRO rechazado, se pide uno nuevo: ${(err as Error).message}`);
      }
    }

    return this.pedirToken(cred, {
      grant_type: "password",
      username: cred.usuario,
      password: cred.password,
      client_id: cred.clientId,
      client_secret: cred.clientSecret,
    });
  }

  private async pedirToken(cred: IccProCredenciales, body: Record<string, string>): Promise<string> {
    const res = await fetch(`${cred.baseUrl}/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(body),
    });
    if (!res.ok) {
      throw new Error(`ICC PRO /token respondió ${res.status}: ${await res.text().catch(() => "")}`);
    }
    const data = (await res.json()) as { access_token: string; refresh_token: string; expires_in: number };
    this.tokens.set(this.claveCache(cred), {
      accessToken: data.access_token,
      refreshToken: data.refresh_token,
      expiraEn: Date.now() + data.expires_in * 1000,
    });
    return data.access_token;
  }

  private async get<T>(
    cred: IccProCredenciales,
    path: string,
    query?: Record<string, string | number | (string | number)[]>,
  ): Promise<T> {
    const token = await this.token(cred);
    const url = new URL(`${cred.baseUrl}${path}`);
    for (const [k, v] of Object.entries(query ?? {})) {
      for (const item of Array.isArray(v) ? v : [v]) url.searchParams.append(k, String(item));
    }
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) {
      throw new Error(`ICC PRO ${path} respondió ${res.status}: ${await res.text().catch(() => "")}`);
    }
    return (await res.json()) as T;
  }

  /** Válvulas del usuario ICC PRO — `Id`/`Name`/`Description`. Ver PDF "Valves API" → `/api/valves`. */
  async listarValvulas(cred: IccProCredenciales): Promise<IccProValvula[]> {
    const data = await this.get<{ Id: number; Name: string; Description: string | null }[]>(cred, "/api/valves");
    return data.map((v) => ({ id: v.Id, nombre: v.Name, descripcion: v.Description ?? null }));
  }

  /**
   * Riego real acumulado por válvula, resolución diaria — la fuente para
   * `registro_riego` una vez que haya credenciales/conectividad reales y el
   * mapeo bloque↔válvula. `desde`/`hasta` son fechas ISO (inclusive); sin
   * `valvulaIds` trae todas las válvulas del usuario. Ver PDF "Accumulations
   * API" → `/api/accumulation/valves`.
   */
  async accumulacionDiaria(
    cred: IccProCredenciales,
    desde: string,
    hasta: string,
    valvulaIds?: number[],
  ): Promise<IccProAccumulacionDia[]> {
    const data = await this.get<{ Time: string; Data: { Id: number; WaterVolume: number; WaterTime: number }[] }[]>(
      cred,
      "/api/accumulation/valves",
      {
        utc: "true",
        fromdatetime: `${desde.replace(/-/g, "")}000000`,
        todatetime: `${hasta.replace(/-/g, "")}235959`,
        resolution: RESOLUCION_DIARIA,
        ...(valvulaIds?.length ? { id: valvulaIds } : {}),
      },
    );
    const out: IccProAccumulacionDia[] = [];
    for (const punto of data) {
      const fecha = formatearFechaIcc(punto.Time);
      for (const v of punto.Data) {
        out.push({ fecha, valvulaId: v.Id, aguaVolumenLitros: v.WaterVolume, aguaTiempoSegundos: v.WaterTime });
      }
    }
    return out;
  }

  async sincronizarRiego(campoId: string): Promise<never> {
    this.log.warn(`sincronizarRiego(${campoId}) — no implementado: falta credenciales cifradas + mapeo de bloques`);
    throw new NotImplementedException(
      "ICC PRO: falta guardar credenciales del campo y el mapeo bloque↔válvula antes de poder sincronizar",
    );
  }
}

/** "20260906235900" (yyyyMMddhhmmss, UTC) -> "2026-09-06". */
function formatearFechaIcc(t: string): string {
  return `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`;
}
