import { BadRequestException, Inject, Injectable, Logger, NotFoundException } from "@nestjs/common";
import { FUENTE_DATOS, type FuenteDatos } from "../datos/fuente-datos";
import { CorreoService } from "../correo/correo.service";
import { AuditoriaService } from "../auditoria/auditoria.service";
import { PrismaService } from "../prisma/prisma.service";
import { hoyLocal, lunesDe, numeroSemanaIso, sumarDias } from "../lib/fecha";
import type { EnviarResumenResultado, ResumenEjecutivo, SeccionResumen } from "../contracts";
import { SECCIONES_RESUMEN, type ContextoResumen, type ProveedorSeccion } from "./seccion";
import { CID_LOGO, correoResumen } from "./resumen-correo";
import { destinatariosAjenos, dominiosPermitidos } from "./destinatarios.logic";

/**
 * Resumen ejecutivo de un campo para una semana: junta las secciones de
 * todos los proveedores registrados (riego, clima…). Sin `lunes`, la semana
 * del último día cerrado (ayer): el lunes muestra la semana que terminó.
 */
@Injectable()
export class ResumenEjecutivoService {
  private readonly log = new Logger(ResumenEjecutivoService.name);

  constructor(
    @Inject(SECCIONES_RESUMEN) private readonly proveedores: ProveedorSeccion[],
    @Inject(FUENTE_DATOS) private readonly fuente: FuenteDatos,
    private readonly correo: CorreoService,
    private readonly auditoria: AuditoriaService,
    private readonly prisma: PrismaService,
  ) {}

  async construir(campoId: string, lunesPedido?: string): Promise<ResumenEjecutivo> {
    const campo = (await this.fuente.campos()).find((c) => c.id === campoId);
    if (!campo) throw new NotFoundException(`Campo ${campoId} no existe`);
    const hoy = hoyLocal();
    const ayer = sumarDias(hoy, -1);
    const lunes = lunesDe(lunesPedido ?? ayer);
    const domingo = sumarDias(lunes, 6);
    // Se evalúa hasta ayer (o el domingo si la semana ya cerró). Semana futura: nada evaluable.
    const evaluadoHasta = domingo < ayer ? domingo : ayer < lunes ? sumarDias(lunes, -1) : ayer;
    const ctx: ContextoResumen = { campoId, lunes, domingo, numero: numeroSemanaIso(lunes), evaluadoHasta, hoy };

    const ordenados = [...this.proveedores].sort((a, b) => a.orden - b.orden);
    const secciones = (
      await Promise.all(
        ordenados.map((p) =>
          p.construir(ctx).catch((err: Error): SeccionResumen | null => {
            // Una sección con problemas no tumba el resumen completo.
            this.log.error(`Sección "${p.id}" del resumen falló: ${err.message}`);
            return null;
          }),
        ),
      )
    ).filter((s): s is SeccionResumen => s !== null);

    return {
      campo: { id: campo.id, nombre: campo.nombre },
      generadoEn: new Date().toISOString(),
      periodo: { lunes, desde: lunes, hasta: domingo, numero: ctx.numero, evaluadoHasta },
      simulado: secciones.some((s) => s.simulado),
      secciones,
    };
  }

  async enviar(
    campoId: string,
    destinatarios: string[],
    lunes: string | undefined,
    quien: { usuarioId: string; ip: string | null },
  ): Promise<EnviarResumenResultado> {
    const usuarios = await this.prisma.usuario.findMany({ where: { activo: true }, select: { email: true, activo: true } });
    const ajenos = destinatariosAjenos(destinatarios, usuarios, dominiosPermitidos());
    if (ajenos.length) {
      throw new BadRequestException(
        `Solo se puede enviar a usuarios de la app o a correos de la empresa. No permitido: ${ajenos.join(", ")}.`,
      );
    }
    const resumen = await this.construir(campoId, lunes);
    const { asunto, texto, html } = correoResumen(resumen, this.correo.appUrl);
    const logo = this.correo.logoAdjunto(CID_LOGO);
    const enviado = await this.correo.enviar(destinatarios, asunto, texto, html, logo ? [logo] : []);
    this.auditoria.registrar({
      usuarioId: quien.usuarioId,
      accion: "resumen_enviado",
      campo: campoId,
      detalle: { destinatarios, semana: resumen.periodo.lunes, enviado },
      ip: quien.ip,
    });
    return { enviados: enviado ? destinatarios.length : 0, smtpConfigurado: this.correo.smtpConfigurado };
  }
}
