/**
 * Número que se desliza hasta su nuevo valor (útil en KPIs al cambiar de semana).
 * Adaptado de motion-primitives (ibelick, MIT): sin Tailwind, con formato
 * configurable y sin crear un componente nuevo en cada render.
 */
import { useEffect } from "react";
import { m, useReducedMotion, useSpring, useTransform, type SpringOptions } from "motion/react";

export interface AnimatedNumberProps {
  value: number;
  /** Texto del número en cada instante. Por defecto, entero con separador de miles chileno. */
  format?: (n: number) => string;
  springOptions?: SpringOptions;
  style?: React.CSSProperties;
  className?: string;
}

const entero = (n: number) => Math.round(n).toLocaleString("es-CL");

export function AnimatedNumber({ value, format = entero, springOptions, style, className }: AnimatedNumberProps) {
  const reducir = useReducedMotion();
  const resorte = useSpring(value, { stiffness: 120, damping: 22, mass: 1, ...springOptions });
  const texto = useTransform(resorte, (v) => format(v));

  useEffect(() => {
    if (reducir) resorte.jump(value);
    else resorte.set(value);
  }, [resorte, value, reducir]);

  // Con «reducir movimiento» (o antes de la primera animación) se muestra el valor final tal cual.
  if (reducir) {
    return (
      <span className={className} style={{ fontVariantNumeric: "tabular-nums", ...style }}>
        {format(value)}
      </span>
    );
  }
  return (
    <m.span className={className} style={{ fontVariantNumeric: "tabular-nums", ...style }}>
      {texto}
    </m.span>
  );
}
