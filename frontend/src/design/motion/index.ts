/**
 * Primitivas de animación. Basadas en `motion` (motion.dev) y en los componentes de
 * motion-primitives (ibelick, MIT), adaptadas al estilo del proyecto (estilos en línea,
 * sin Tailwind). Todas respetan «reducir movimiento» del sistema.
 */
export { AnimatedNumber, type AnimatedNumberProps } from "./AnimatedNumber";
export { AnimatedGroup, type AnimatedGroupProps, type PresetGrupo } from "./AnimatedGroup";
export { InView, type InViewProps } from "./InView";
export { NumeroAnimado } from "./NumeroAnimado";
export { leerNumeroChileno, formatearNumeroChileno, type NumeroLeido } from "./numeroChileno";
export { EntradaPagina } from "./EntradaPagina";
