/**
 * Muestra un número ya formateado («85,3», «1.234», «+3,2%») y, si cambia, lo desliza
 * hasta el nuevo valor. Si el texto no es un número («—», «sin datos»), lo deja tal cual.
 *
 * Los KPIs llegan como texto (ya formateados al estilo chileno); acá se lee ese texto,
 * se anima el valor y se vuelve a escribir con el mismo formato, así lo que se ve al
 * final es exactamente el texto original.
 */
import { useMemo, type CSSProperties } from "react";
import { AnimatedNumber } from "./AnimatedNumber";
import { formatearNumeroChileno, leerNumeroChileno } from "./numeroChileno";

export function NumeroAnimado({ texto, style, className }: { texto: string; style?: CSSProperties; className?: string }) {
  const leido = useMemo(() => leerNumeroChileno(texto), [texto]);
  if (!leido) {
    return (
      <span className={className} style={style}>
        {texto}
      </span>
    );
  }
  const { prefijo, valor, decimales, sufijo } = leido;
  return (
    <span className={className} style={style}>
      {prefijo}
      <AnimatedNumber value={valor} format={(n) => formatearNumeroChileno(n, decimales)} />
      {sufijo}
    </span>
  );
}
