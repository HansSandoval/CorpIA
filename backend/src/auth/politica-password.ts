import { PASSWORD_INICIAL } from "../contracts";

/**
 * Política de contraseñas elegidas por el usuario (no aplica a la inicial
 * `Corpia123`, que la asigna el sistema y obliga a cambiarse al entrar).
 * Devuelve la lista de problemas; vacía = válida.
 */
export function problemasPassword(password: string, email?: string): string[] {
  const p: string[] = [];
  if (password.length < 8) p.push("Debe tener al menos 8 caracteres.");
  if (password.length > 128) p.push("No puede superar 128 caracteres.");
  if (!/[a-z]/.test(password)) p.push("Debe incluir al menos una minúscula.");
  if (!/[A-Z]/.test(password)) p.push("Debe incluir al menos una mayúscula.");
  if (!/[0-9]/.test(password)) p.push("Debe incluir al menos un número.");
  if (password.toLowerCase() === PASSWORD_INICIAL.toLowerCase()) {
    p.push("No puede ser la contraseña inicial.");
  }
  const usuarioCorreo = email?.split("@")[0]?.toLowerCase();
  if (usuarioCorreo && usuarioCorreo.length >= 4 && password.toLowerCase().includes(usuarioCorreo)) {
    p.push("No puede contener tu correo.");
  }
  return p;
}
