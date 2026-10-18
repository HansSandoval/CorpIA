/**
 * Sesión y administración de usuarios. Siempre contra el backend (no hay
 * mock): sin backend no hay login.
 */
import { http, send } from "./client";
import type {
  EntradaAuditoria,
  LoginResultado,
  UsuarioAdmin,
  UsuarioConInvitacion,
  UsuarioCrearInput,
  UsuarioEditarInput,
  UsuarioPublico,
} from "./types";

export const authApi = {
  me: () => http<UsuarioPublico>("/auth/me"),
  login: (email: string, password: string) => send<LoginResultado>("POST", "/auth/login", { email, password }),
  logout: () => send<void>("POST", "/auth/logout"),
  cambiarPassword: (actual: string, nueva: string) =>
    send<LoginResultado>("POST", "/auth/cambiar-password", { actual, nueva }),
  olvidePassword: (email: string) => send<{ mensaje: string }>("POST", "/auth/olvide-password", { email }),
  restablecerPassword: (token: string, nueva: string) =>
    send<{ mensaje: string }>("POST", "/auth/restablecer-password", { token, nueva }),
};

export const usuariosApi = {
  listar: () => http<UsuarioAdmin[]>("/usuarios"),
  campos: () => http<{ id: string; nombre: string }[]>("/usuarios/campos"),
  crear: (input: UsuarioCrearInput) => send<UsuarioConInvitacion>("POST", "/usuarios", input),
  editar: (id: string, input: UsuarioEditarInput) => send<UsuarioAdmin>("PATCH", `/usuarios/${id}`, input),
  restablecerPassword: (id: string) => send<UsuarioConInvitacion>("POST", `/usuarios/${id}/restablecer-password`),
  /** Manda un correo de prueba al propio admin: comprueba que el envío de correos funciona. */
  probarCorreo: () => send<{ enviado: boolean; smtpConfigurado: boolean }>("POST", "/usuarios/probar-correo"),
  desactivar: (id: string) => send<UsuarioAdmin>("DELETE", `/usuarios/${id}`),
  auditoria: (limite = 100) => http<EntradaAuditoria[]>("/usuarios/auditoria", { limite }),
};

/** Misma política que el backend (`politica-password.ts`), para avisar antes de enviar. */
export function problemasPassword(password: string, email?: string): string[] {
  const p: string[] = [];
  if (password.length < 8) p.push("Al menos 8 caracteres");
  if (!/[a-z]/.test(password)) p.push("una minúscula");
  if (!/[A-Z]/.test(password)) p.push("una mayúscula");
  if (!/[0-9]/.test(password)) p.push("un número");
  if (password.toLowerCase() === "corpia123") p.push("una contraseña poco conocida");
  const local = email?.split("@")[0]?.toLowerCase();
  if (local && local.length >= 4 && password.toLowerCase().includes(local)) p.push("sin tu correo");
  return p;
}
