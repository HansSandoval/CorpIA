import {
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Throttle } from "@nestjs/throttler";
import { AutenticadoGuard, Roles, UsuarioActual } from "../auth/guards";
import type { UsuarioAutenticado } from "../auth/auth.service";
import { CampoAccessGuard } from "../common/guards/campo-access.guard";
import { RangoFechasQueryDto } from "../common/dto/queries.dto";
import { InformeIccService, type ArchivoSubido } from "./informe-icc.service";

/** Un informe de 10.000 filas (el tope del ICC) pesa cerca de 1,6 MB. */
const TAMANO_MAXIMO = 8 * 1024 * 1024;

/**
 * Informe de riego del ICC. Leer lo cargado puede cualquier rol (como el resto
 * del riego); subir o deshacer un informe, solo administrador y administrador
 * de campo (este último en sus campos, por `CampoAccessGuard`).
 */
@Controller("campos/:campoId/riego/icc")
@UseGuards(CampoAccessGuard)
export class InformeIccController {
  constructor(private readonly informes: InformeIccService) {}

  @Get("cargas")
  listar(@Param("campoId") campoId: string) {
    return this.informes.listar(campoId);
  }

  /** Cada carga recalcula el riego del campo: se limita más que el resto de la API. */
  @Post("cargas")
  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  @UseGuards(AutenticadoGuard)
  @Roles("admin", "admin_campo")
  @UseInterceptors(FileInterceptor("archivo", { limits: { fileSize: TAMANO_MAXIMO, files: 1 } }))
  cargar(
    @Param("campoId") campoId: string,
    @UploadedFile() archivo: ArchivoSubido | undefined,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ) {
    return this.informes.cargar(campoId, archivo, usuario.id);
  }

  @Delete("cargas/:cargaId")
  @Throttle({ default: { limit: 12, ttl: 60_000 } })
  @UseGuards(AutenticadoGuard)
  @Roles("admin", "admin_campo")
  deshacer(@Param("campoId") campoId: string, @Param("cargaId", ParseUUIDPipe) cargaId: string) {
    return this.informes.deshacer(campoId, cargaId);
  }

  /** Control de heladas: activaciones del rango (programas con "HELADA" en el nombre). */
  @Get("heladas")
  heladas(@Param("campoId") campoId: string, @Query() query: RangoFechasQueryDto) {
    return this.informes.heladas(campoId, query.desde, query.hasta);
  }

  /** Detalle por bloque y día (horas por reloj y por contador, cortes, caudal). */
  @Get("dias")
  dias(@Param("campoId") campoId: string, @Query() query: RangoFechasQueryDto) {
    return this.informes.dias(campoId, query.desde, query.hasta);
  }
}
