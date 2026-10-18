/**
 * Entrada escalonada de un grupo de elementos (tarjetas, filas, KPIs).
 * Adaptado de motion-primitives (ibelick, MIT): sin Tailwind y con solo los
 * presets sobrios que calzan con una herramienta de trabajo.
 */
import { Children, useMemo, type CSSProperties, type ReactNode } from "react";
import { m, useReducedMotion, type Variants } from "motion/react";

export type PresetGrupo = "fade" | "slide" | "scale" | "blur" | "blur-slide";

const PRESETS: Record<PresetGrupo, Variants> = {
  fade: { hidden: { opacity: 0 }, visible: { opacity: 1 } },
  slide: { hidden: { opacity: 0, y: 12 }, visible: { opacity: 1, y: 0 } },
  scale: { hidden: { opacity: 0, scale: 0.96 }, visible: { opacity: 1, scale: 1 } },
  blur: { hidden: { opacity: 0, filter: "blur(4px)" }, visible: { opacity: 1, filter: "blur(0px)" } },
  "blur-slide": { hidden: { opacity: 0, filter: "blur(4px)", y: 12 }, visible: { opacity: 1, filter: "blur(0px)", y: 0 } },
};

export interface AnimatedGroupProps {
  children: ReactNode;
  preset?: PresetGrupo;
  /** Segundos entre un elemento y el siguiente. */
  stagger?: number;
  /** Duración de cada elemento, en segundos. */
  duracion?: number;
  style?: CSSProperties;
  className?: string;
  /** Estilo de cada envoltorio de elemento (por ejemplo, para que mantenga el layout de una grilla). */
  itemStyle?: CSSProperties;
}

export function AnimatedGroup({
  children,
  preset = "slide",
  stagger = 0.06,
  duracion = 0.28,
  style,
  className,
  itemStyle,
}: AnimatedGroupProps) {
  const reducir = useReducedMotion();
  const contenedor = useMemo<Variants>(() => ({ hidden: {}, visible: { transition: { staggerChildren: stagger } } }), [stagger]);
  const item = useMemo<Variants>(() => {
    const base = PRESETS[preset];
    return { hidden: base.hidden, visible: { ...(base.visible as object), transition: { duration: duracion, ease: "easeOut" } } };
  }, [preset, duracion]);

  if (reducir) {
    return (
      <div className={className} style={style}>
        {children}
      </div>
    );
  }
  return (
    <m.div className={className} style={style} initial="hidden" animate="visible" variants={contenedor}>
      {Children.map(children, (hijo, i) => (
        <m.div key={i} variants={item} style={itemStyle}>
          {hijo}
        </m.div>
      ))}
    </m.div>
  );
}
