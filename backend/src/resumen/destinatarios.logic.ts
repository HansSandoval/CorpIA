/**
 * A quién se le puede mandar el resumen ejecutivo: a los usuarios activos de la app y a los
 * correos de los dominios de `RESUMEN_DOMINIOS`. Así el correo de la empresa no sirve para
 * escribirle a cualquiera ni para sacar datos del campo hacia afuera.
 */
export function dominiosPermitidos(env: NodeJS.ProcessEnv = process.env): string[] {
  return (env.RESUMEN_DOMINIOS ?? "")
    .split(/[\s,;]+/)
    .map((d) => d.trim().toLowerCase().replace(/^@/, ""))
    .filter(Boolean);
}

/** Los destinatarios que NO están permitidos. */
export function destinatariosAjenos(destinatarios: string[], usuarios: { email: string; activo: boolean }[], dominios: string[]): string[] {
  const registrados = new Set(usuarios.filter((u) => u.activo).map((u) => u.email.toLowerCase()));
  return destinatarios.filter((d) => {
    const correo = d.trim().toLowerCase();
    return !registrados.has(correo) && !dominios.includes(correo.slice(correo.lastIndexOf("@") + 1));
  });
}
