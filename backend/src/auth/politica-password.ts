import { PASSWORD_INICIAL } from "../contracts";

/**
 * Política de contraseñas elegidas por el usuario. Ya no existe una clave inicial: las cuentas
 * nuevas eligen la suya con un enlace de un solo uso. `Corpia123` (la clave inicial de versiones
 * anteriores) sigue prohibida por ser conocida. Devuelve la lista de problemas; vacía = válida.
 */
export function problemasPassword(password: string, email?: string): string[] {
  const p: string[] = [];
  if (password.length < 8) p.push("Debe tener al menos 8 caracteres.");
  if (password.length > 128) p.push("No puede superar 128 caracteres.");
  // bcrypt solo lee los primeros 72 bytes: lo que viniera después se ignoraría en silencio (se podría entrar sin escribirlo).
  else if (Buffer.byteLength(password, "utf8") > 72) p.push("Es demasiado larga: máximo 72 bytes (unos 72 caracteres; las tildes y símbolos cuentan doble).");
  if (!/[a-z]/.test(password)) p.push("Debe incluir al menos una minúscula.");
  if (!/[A-Z]/.test(password)) p.push("Debe incluir al menos una mayúscula.");
  if (!/[0-9]/.test(password)) p.push("Debe incluir al menos un número.");
  if (password.toLowerCase() === PASSWORD_INICIAL.toLowerCase()) {
    p.push("Esa contraseña es muy conocida; elige otra.");
  }
  const usuarioCorreo = email?.split("@")[0]?.toLowerCase();
  if (usuarioCorreo && usuarioCorreo.length >= 4 && password.toLowerCase().includes(usuarioCorreo)) {
    p.push("No puede contener tu correo.");
  }
  return p;
}
