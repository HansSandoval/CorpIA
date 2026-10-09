/**
 * ¿Se está viendo en un teléfono (o una tableta en vertical)? Para lo que no se resuelve solo con CSS
 * (menú lateral vs. cajón, panel al lado vs. hoja inferior, medidas de la
 * planilla). El resto del ajuste a pantalla chica va en `index.css`.
 */
import { useEffect, useState } from "react";

/**
 * Hasta este ancho se usa la disposición de teléfono. Incluye la tableta en
 * vertical: con el menú lateral fijo, a la planilla y a los tableros les
 * quedaría muy poco ancho. Mismo corte que el `@media` de `index.css`.
 */
export const ANCHO_MOVIL = 900;

const CONSULTA = `(max-width: ${ANCHO_MOVIL}px)`;

export function useEsMovil(): boolean {
  const [esMovil, setEsMovil] = useState(() => window.matchMedia(CONSULTA).matches);
  useEffect(() => {
    const mq = window.matchMedia(CONSULTA);
    const alCambiar = () => setEsMovil(mq.matches);
    alCambiar();
    mq.addEventListener("change", alCambiar);
    return () => mq.removeEventListener("change", alCambiar);
  }, []);
  return esMovil;
}
