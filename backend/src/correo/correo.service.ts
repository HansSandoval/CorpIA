import { Global, Injectable, Logger, Module } from "@nestjs/common";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import * as nodemailer from "nodemailer";
import type { Transporter } from "nodemailer";
import type { Attachment } from "nodemailer/lib/mailer";

/**
 * Envío de correos por SMTP (sirve Gmail con contraseña de aplicación,
 * Outlook/Office 365, Resend, SendGrid, el SMTP de la empresa…).
 *
 * Variables: SMTP_HOST, SMTP_PORT (587 por defecto), SMTP_USER, SMTP_PASS,
 * SMTP_FROM ("CorpIA <no-reply@dominio>"), SMTP_SECURE ("true" para 465).
 * `APP_URL` es la URL pública del frontend, para armar los enlaces.
 *
 * Sin SMTP_HOST no se envía nada: el contenido (con el enlace) se escribe en
 * el log del servidor, para poder operar en desarrollo.
 */
@Injectable()
export class CorreoService {
  private readonly log = new Logger(CorreoService.name);
  private readonly transporter: Transporter | null;

  constructor() {
    const host = process.env.SMTP_HOST;
    this.transporter = host
      ? nodemailer.createTransport({
          host,
          port: Number(process.env.SMTP_PORT ?? 587),
          secure: process.env.SMTP_SECURE === "true",
          auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
        })
      : null;
    if (!host) this.log.warn("SMTP_HOST no configurado: los correos se escriben en el log en vez de enviarse.");
  }

  get smtpConfigurado(): boolean {
    return this.transporter !== null;
  }

  /** Logo PNG (`backend/assets`) para incrustar en el HTML con `cid:`; null si no está. */
  logoAdjunto(cid: string): Attachment | null {
    // dist/<modulo>/ en ejecución, src/<modulo>/ en los tests: assets queda a 2 niveles.
    const ruta = join(__dirname, "..", "..", "assets", "logo-corpora.png");
    return existsSync(ruta) ? { filename: "logo-corpora.png", content: readFileSync(ruta), cid } : null;
  }

  get appUrl(): string {
    return (process.env.APP_URL ?? process.env.CORS_ORIGIN?.split(",")[0] ?? "http://localhost:5173").replace(/\/$/, "");
  }

  /** Nunca lanza: un correo que no sale no debe romper el flujo que lo pidió (se loguea). */
  async enviar(
    para: string | string[],
    asunto: string,
    texto: string,
    html: string,
    adjuntos: Attachment[] = [],
  ): Promise<boolean> {
    const lista = Array.isArray(para) ? para.join(", ") : para;
    if (!this.transporter) {
      this.log.log(`[correo no enviado — sin SMTP] Para: ${lista} | ${asunto}\n${texto}`);
      return false;
    }
    try {
      await this.transporter.sendMail({
        from: process.env.SMTP_FROM ?? process.env.SMTP_USER,
        to: para,
        subject: asunto,
        text: texto,
        html,
        attachments: adjuntos,
      });
      return true;
    } catch (err) {
      this.log.error(`No se pudo enviar correo a ${lista}: ${(err as Error).message}`);
      return false;
    }
  }

  async bienvenida(para: string, nombre: string, passwordInicial: string): Promise<boolean> {
    const url = `${this.appUrl}/`;
    const texto =
      `Hola ${nombre},\n\nSe creó tu cuenta en CorpIA.\n\n` +
      `Usuario: ${para}\nContraseña inicial: ${passwordInicial}\n\n` +
      `Entra en ${url}. Al ingresar se te pedirá cambiar la contraseña.\n`;
    const html = plantilla(
      `Hola ${esc(nombre)},`,
      `<p>Se creó tu cuenta en CorpIA.</p>
       <p><b>Usuario:</b> ${esc(para)}<br><b>Contraseña inicial:</b> ${esc(passwordInicial)}</p>
       <p>Al ingresar se te pedirá cambiar la contraseña.</p>`,
      url,
      "Entrar a CorpIA",
    );
    return this.enviar(para, "Tu cuenta en CorpIA", texto, html);
  }

  async recuperacion(para: string, nombre: string, token: string, minutos: number): Promise<boolean> {
    const url = `${this.appUrl}/?restablecer=${encodeURIComponent(token)}`;
    const texto =
      `Hola ${nombre},\n\nPediste restablecer tu contraseña de CorpIA. Usa este enlace (vale ${minutos} minutos, un solo uso):\n\n${url}\n\n` +
      `Si no fuiste tú, ignora este correo; tu contraseña no cambia.\n`;
    const html = plantilla(
      `Hola ${esc(nombre)},`,
      `<p>Pediste restablecer tu contraseña de CorpIA. El enlace vale ${minutos} minutos y sirve una sola vez.</p>
       <p>Si no fuiste tú, ignora este correo; tu contraseña no cambia.</p>`,
      url,
      "Restablecer contraseña",
    );
    return this.enviar(para, "Restablecer contraseña — CorpIA", texto, html);
  }
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function plantilla(saludo: string, cuerpo: string, url: string, boton: string): string {
  return `<div style="font-family:Arial,sans-serif;max-width:520px;margin:0 auto;color:#15213F">
  <div style="border-bottom:3px solid #2E7A47;padding:12px 0;font-weight:bold;font-size:18px;color:#22397A">CorpIA · Córpora Agrícola</div>
  <p>${saludo}</p>${cuerpo}
  <p><a href="${esc(url)}" style="display:inline-block;background:#22397A;color:#fff;padding:10px 18px;border-radius:4px;text-decoration:none">${boton}</a></p>
  <p style="color:#66728A;font-size:12px">Si el botón no funciona, copia este enlace: ${esc(url)}</p>
</div>`;
}

@Global()
@Module({ providers: [CorreoService], exports: [CorreoService] })
export class CorreoModule {}
