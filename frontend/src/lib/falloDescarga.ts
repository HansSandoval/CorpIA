/** Una descarga que falla no puede quedar en silencio: el usuario cree que no hizo clic. */
export function avisarFalloDescarga(e: unknown) {
  console.error(e);
  window.alert("No se pudo generar el archivo. Recarga la página e inténtalo de nuevo.");
}
