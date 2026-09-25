import { Injectable } from "@nestjs/common";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import * as m from "./mappers";
import { etoHistoricoEditable } from "./calculos";
import type { ExcelData } from "./datos.service";
import type { FuenteDatos } from "./fuente-datos";

/**
 * `FuenteDatos` sobre la foto del Excel (`prisma/seed-data.json`), sin base.
 * Solo para tests y para comparar paridad con `FuentePostgres`; la app en
 * ejecución siempre lee de Postgres.
 */
@Injectable()
export class FuenteExcel implements FuenteDatos {
  readonly x: ExcelData = JSON.parse(readFileSync(join(__dirname, "..", "..", "prisma", "seed-data.json"), "utf-8"));

  private existe(campoId: string) {
    return m.campos(this.x).some((c) => c.id === campoId);
  }

  async campos() {
    return m.campos(this.x);
  }
  async bloques(campoId: string) {
    return this.existe(campoId) ? m.bloques(this.x, campoId) : [];
  }
  async plantillas(campoId: string) {
    return m.plantillas(this.x, campoId);
  }
  async etoHistorico(_campoId: string) {
    return etoHistoricoEditable(m.etoHistoricoBase(this.x));
  }
  async ayudaBase(_campoId: string) {
    return m.ayudaBase(this.x);
  }
  async clima(_campoId: string, desde?: string, hasta?: string) {
    return m.climaDiario(this.x, desde, hasta);
  }
  async registroDiario(_campoId: string, desde?: string, hasta?: string) {
    return m.registroDiario(this.x, desde, hasta);
  }
  async registroMensual(_campoId: string, desde?: string, hasta?: string) {
    return m.registroMensual(this.x, desde, hasta);
  }
  async mesesConRegistro(_campoId: string) {
    return m.mesesConRegistro(this.x);
  }
  async ultimosRiegosLargos(_campoId: string) {
    return m.ultimosRiegosLargos(this.x);
  }
  async ultimoRiegoPrevio(_campoId: string, antesDe: string) {
    return m.ultimoRiegoPrevio(this.x, antesDe);
  }
  async caudalimetro(_campoId: string, anio?: number) {
    return m.caudalimetro(this.x, anio);
  }
}
