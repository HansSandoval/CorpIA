/** Para cerrar una ventana con cambios: true si no hay nada sin guardar o si la persona acepta perderlo. */
export function descartarCambios(sucio: boolean): boolean {
  return !sucio || window.confirm("Hay cambios sin guardar. ¿Descartarlos?");
}
