import { Global, Injectable, Logger, Module, type OnModuleInit } from "@nestjs/common";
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
export class CorreoService implements OnModuleInit {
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

  /** Al arrancar, comprueba la conexión y las credenciales SMTP (no bloquea: solo deja el resultado en el log). */
  onModuleInit(): void {
    if (!this.transporter) return;
    this.transporter
      .verify()
      .then(() => this.log.log(`SMTP listo: ${process.env.SMTP_HOST}:${process.env.SMTP_PORT ?? 587}`))
      .catch((err: Error) =>
        this.log.error(`SMTP configurado pero no responde o rechaza las credenciales (${err.message}). Las invitaciones no saldrán por correo.`),
      );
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
      // El cuerpo puede traer un enlace de un solo uso: solo se muestra en desarrollo.
      const detalle = process.env.NODE_ENV === "production" ? "" : `\n${texto}`;
      this.log.log(`[correo no enviado — sin SMTP] Para: ${lista} | ${asunto}${detalle}`);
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

  /** Enlace con el que una cuenta nueva (o restablecida) elige su contraseña. No lleva ninguna clave. */
  urlInvitacion(token: string): string {
    return `${this.appUrl}/?restablecer=${encodeURIComponent(token)}`;
  }

  async invitacion(para: string, nombre: string, token: string, horas: number): Promise<boolean> {
    const url = this.urlInvitacion(token);
    const texto =
      `Hola ${nombre},\n\nSe creó tu cuenta en CorpIA (o se restableció tu acceso).\n\n` +
      `Elige tu contraseña con este enlace (vale ${horas} horas y sirve una sola vez):\n\n${url}\n\n` +
      `Tu usuario es este mismo correo: ${para}\nSi no esperabas este mensaje, ignóralo.\n`;
    const html = plantilla(
      `Hola ${esc(nombre)},`,
      `<p>Se creó tu cuenta en CorpIA (o se restableció tu acceso).</p>
       <p>Elige tu contraseña con el botón de abajo. El enlace vale ${horas} horas y sirve una sola vez.</p>
       <p><b>Tu usuario:</b> ${esc(para)}</p>
       <p style="color:#66728A;font-size:12px">Si no esperabas este mensaje, ignóralo.</p>`,
      url,
      "Elegir mi contraseña",
    );
    return this.enviar(para, "Tu acceso a CorpIA", texto, html);
  }

  /** Correo de prueba para comprobar que el envío funciona (lo pide un admin a su propio correo). */
  async prueba(para: string): Promise<boolean> {
    const texto = "Este es un correo de prueba de CorpIA. Si lo recibes, el envío de correos está funcionando.\n";
    const html = plantilla("Prueba de correo", "<p>Si lo recibes, el envío de correos de CorpIA está funcionando.</p>", this.appUrl + "/", "Abrir CorpIA");
    return this.enviar(para, "Prueba de correo — CorpIA", texto, html);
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
