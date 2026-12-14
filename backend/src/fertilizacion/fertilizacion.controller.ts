import { BadRequestException, Body, Controller, Delete, Get, Param, ParseUUIDPipe, Post, Put, UploadedFile, UseGuards, UseInterceptors } from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { Throttle } from "@nestjs/throttler";
import { AutenticadoGuard, Roles, UsuarioActual } from "../auth/guards";
import type { UsuarioAutenticado } from "../auth/auth.service";
import type { FertAjustesInput } from "../contracts";
import { CampoAccessGuard } from "../common/guards/campo-access.guard";
import { AjustesInputDto, AplicacionesInputDto, ProgramaInputDto } from "./dto/fertilizacion.dto";
import { FertilizacionService, type ArchivoSubido } from "./fertilizacion.service";

/** El libro real pesa ~40 KB; 8 MB deja margen sin abrir la puerta a archivos enormes. */
const TAMANO_MAXIMO = 8 * 1024 * 1024;
const CUENTA_MAX = 99_999_999;

/**
 * Fertilización (fertirriego). Leer puede cualquier rol; escribir, quien puede editar el campo
 * (`CampoAccessGuard`). Importar el libro reemplaza lo importado antes: solo administrador y
 * administrador de campo, como la carga del ICC.
 */
@Controller("campos/:campoId/fertilizacion")
@UseGuards(CampoAccessGuard)
export class FertilizacionController {
  constructor(private readonly fert: FertilizacionService) {}

  @Get()
  datos(@Param("campoId") campoId: string) {
    return this.fert.datos(campoId);
  }

  @Put("aplicaciones")
  guardarAplicaciones(@Param("campoId") campoId: string, @Body() body: AplicacionesInputDto, @UsuarioActual() usuario: UsuarioAutenticado) {
    return this.fert.guardarAplicaciones(
      campoId,
      body.aplicaciones.map((a) => ({ ...a, real: a.real ?? null, aplicadorId: a.aplicadorId ?? null })),
      usuario?.id ?? null,
    );
  }

  @Delete("aplicaciones/:id")
  quitarAplicacion(@Param("campoId") campoId: string, @Param("id", ParseUUIDPipe) id: string) {
    return this.fert.quitarAplicacion(campoId, id);
  }

  @Put("programa")
  guardarPrograma(@Param("campoId") campoId: string, @Body() body: ProgramaInputDto) {
    return this.fert.guardarPrograma(campoId, { ...body, dosis: body.dosis ?? null });
  }

  @Put("ajustes")
  guardarAjustes(@Param("campoId") campoId: string, @Body() body: AjustesInputDto) {
    const listas = [body.aplicadores, body.productos, body.cuentas].filter((x) => x !== undefined);
    if (listas.length !== 1) throw new BadRequestException("Envía una sola lista: aplicadores, productos o cuentas.");
    let entrada: FertAjustesInput;
    if (body.aplicadores) entrada = { aplicadores: body.aplicadores };
    else if (body.productos) {
      entrada = {
        productos: body.productos.map((p) => ({
          ...p,
          densidad: p.densidad ?? null,
          sacoKg: p.sacoKg ?? null,
          topeKgHaMm: p.topeKgHaMm ?? null,
          precio: p.precio ?? null,
        })),
      };
    } else {
      const cuentas = body.cuentas!;
      if (Object.keys(cuentas).length > 500) throw new BadRequestException("Demasiados bloques.");
      for (const [codigo, cuenta] of Object.entries(cuentas)) {
        if (codigo.length > 64 || (cuenta !== null && (!Number.isInteger(cuenta) || cuenta < 0 || cuenta > CUENTA_MAX))) {
          throw new BadRequestException("Cada cuenta debe ser un número entero o vacía.");
        }
      }
      entrada = { cuentas };
    }
    return this.fert.guardarAjustes(campoId, entrada);
  }

  @Post("libro")
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  @UseGuards(AutenticadoGuard)
  @Roles("admin", "admin_campo")
  @UseInterceptors(FileInterceptor("archivo", { limits: { fileSize: TAMANO_MAXIMO, files: 1 } }))
  importarLibro(
    @Param("campoId") campoId: string,
    @UploadedFile() archivo: ArchivoSubido | undefined,
    @UsuarioActual() usuario: UsuarioAutenticado,
  ) {
    return this.fert.importarLibro(campoId, archivo, usuario?.id ?? null);
  }
}
