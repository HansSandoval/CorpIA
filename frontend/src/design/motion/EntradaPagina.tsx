/**
 * Entrada suave de una pantalla al abrirla: solo opacidad (sin movimiento ni
 * transformaciones, que podrían interferir con `position: sticky` o `fixed` de lo que
 * contiene). Corre una vez al montar; con «reducir movimiento» no anima.
 */
import type { ReactNode } from "react";
import { m, useReducedMotion } from "motion/react";

export function EntradaPagina({ children }: { children: ReactNode }) {
  const reducir = useReducedMotion();
  if (reducir) return <>{children}</>;
  return (
    <m.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.18, ease: "easeOut" }}>
      {children}
    </m.div>
  );
}
