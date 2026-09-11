import { Injectable, Logger, NotImplementedException } from "@nestjs/common";

/**
 * Cliente de WiseConn / DropControl (mismo sistema).
 *
 * NO IMPLEMENTADO en Fase 1 — es andamiaje. El cliente real, verificado contra
 * el swagger, está en `referencia/python/wiseconn.py`; hay que portarlo acá.
 *
 * Hechos que ya sabemos (ver ARQUITECTURA §5.1):
 *   - Base: https://api.wiseconn.com   ·   header `api_key`   ·   3 req/s
 *   - IDs de medida deterministas: ETo = 6-{zona}-1, Etc = 6-{zona}-2,
 *     tiempo de riego = 5-{zona}-5
 *   - "precipitation" = agua APLICADA por el riego, NO la lluvia
 *   - La api_key por campo vive en `integraciones_campo.credenciales_cifradas`
 *     (JSON cifrado: { "api_key": "..." })
 *   - Para La Redonda hoy solo hay ETo + lluvia; NO datos de riego.
 */
@Injectable()
export class WiseconnService {
  private readonly log = new Logger(WiseconnService.name);

  async sincronizarClima(campoId: string): Promise<never> {
    this.log.warn(`sincronizarClima(${campoId}) — no implementado (Fase 2)`);
    throw new NotImplementedException("WiseConn se conecta en Fase 2");
  }
}
