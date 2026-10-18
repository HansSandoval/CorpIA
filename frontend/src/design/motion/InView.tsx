/**
 * Aparece suavemente cuando entra a la pantalla (secciones largas, gráficos).
 * Adaptado de motion-primitives (ibelick, MIT): sin Tailwind; `once` por
 * defecto, para no volver a animar cada vez que se hace scroll.
 */
import { useRef, type CSSProperties, type ReactNode } from "react";
import { m, useInView, useReducedMotion, type Transition, type UseInViewOptions, type Variant } from "motion/react";

export interface InViewProps {
  children: ReactNode;
  variants?: { hidden: Variant; visible: Variant };
  transition?: Transition;
  viewOptions?: UseInViewOptions;
  /** Animar solo la primera vez que entra (por defecto, sí). */
  once?: boolean;
  style?: CSSProperties;
  className?: string;
}

const PREDETERMINADO = {
  hidden: { opacity: 0, y: 10 },
  visible: { opacity: 1, y: 0 },
};

export function InView({
  children,
  variants = PREDETERMINADO,
  transition = { duration: 0.3, ease: "easeOut" },
  viewOptions,
  once = true,
  style,
  className,
}: InViewProps) {
  const reducir = useReducedMotion();
  const ref = useRef<HTMLDivElement>(null);
  const visible = useInView(ref, { once, amount: "some", ...viewOptions });

  if (reducir) {
    return (
      <div className={className} style={style}>
        {children}
      </div>
    );
  }
  return (
    <m.div ref={ref} className={className} style={style} initial="hidden" animate={visible ? "visible" : "hidden"} variants={variants} transition={transition}>
      {children}
    </m.div>
  );
}
