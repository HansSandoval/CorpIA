import { CanActivate, ExecutionContext, ForbiddenException, Injectable, NotFoundException } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { DatosService } from "../../datos/datos.service";
import { campos } from "../../datos/mappers";
import {
  MENSAJE_DEBE_CAMBIAR,
  SOLO_CALCULO,
  SesionResolver,
  puedeEditarCampo,
  type RequestAutenticado,
} from "../../auth/guards";

export type RequestConCampo = RequestAutenticado;

const METODOS_LECTURA = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Toda ruta `/campos/:campoId/...`:
 *   1. exige sesión válida (401) y clave inicial ya cambiada (403);
 *   2. el campo debe existir (404);
 *   3. LECTURA: cualquier rol ve cualquier campo (admin, general,
 *      admin_campo y auditor ven todos);
 *   4. ESCRITURA (POST/PUT/PATCH/DELETE): admin y general en cualquier campo,
 *      admin_campo solo en sus campos asignados, auditor nunca (403).
 *
 * Es la única barrera de autorización de los datos de riego: los
 * controladores de planificación, programa diario, riego y clima la aplican
 * a nivel de clase, así que una ruta nueva queda protegida por defecto.
 */
@Injectable()
export class CampoAccessGuard implements CanActivate {
  constructor(
    private readonly datos: DatosService,
    private readonly sesion: SesionResolver,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest<RequestConCampo>();
    const usuario = await this.sesion.resolver(req);
    if (usuario.debeCambiarPassword) throw new ForbiddenException(MENSAJE_DEBE_CAMBIAR);

    const campoId = req.params.campoId as string;
    if (!campos(this.datos.excel).some((c) => c.id === campoId)) {
      throw new NotFoundException(`Campo ${campoId} no existe`);
    }

    const soloCalculo = this.reflector.get<boolean>(SOLO_CALCULO, ctx.getHandler());
    if (METODOS_LECTURA.has(req.method) || soloCalculo) return true;
    if (!puedeEditarCampo(usuario, campoId)) {
      throw new ForbiddenException(
        usuario.rol === "auditor"
          ? "Tu rol (auditor) es de solo lectura."
          : "Solo puedes editar los campos que tienes asignados.",
      );
    }
    return true;
  }
}
