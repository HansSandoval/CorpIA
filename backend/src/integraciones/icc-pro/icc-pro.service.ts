import { Injectable, Logger, NotImplementedException } from "@nestjs/common";

/**
 * Cliente de ICC PRO (Mottech).
 *
 * NO IMPLEMENTADO en Fase 1 — andamiaje. Ver `referencia/ICC-PRO-REST-API-5.2.pdf`
 * y ARQUITECTURA §5.2.
 *
 * Hechos:
 *   - API REST ON-PREMISE: `http://<host-del-fundo>/iccpro/...` — no es nube.
 *   - Auth OAuth2 password grant: client_id + client_secret (los da Mottech) +
 *     usuario/clave ICC PRO. Token 2 h + refresh.
 *   - `/api/accumulation/valves` da WaterVolume (L) y WaterTime (s) por válvula,
 *     resolución diaria → alimenta `riego_eventos` / `registro_riego`.
 *   - Credenciales por campo en `integraciones_campo.credenciales_cifradas`
 *     (JSON cifrado: base_url, client_id, client_secret, usuario, password).
 *   - DECISIÓN PENDIENTE (§8.3): ¿el servidor en la nube alcanza el ICC PRO del
 *     fundo, o hace falta un agente on-premise? Mientras tanto, la vía primaria
 *     de ingreso es subir el informe `.xls` (ver `icc-xls.service.ts`, por crear).
 */
@Injectable()
export class IccProService {
  private readonly log = new Logger(IccProService.name);

  async sincronizarRiego(campoId: string): Promise<never> {
    this.log.warn(`sincronizarRiego(${campoId}) — no implementado (Fase 2)`);
    throw new NotImplementedException("ICC PRO se conecta en Fase 2");
  }
}
