/**
 * Qué popover/menú de ayuda contextual está abierto: anotación de celda
 * (doble clic), edición rápida de fila (clic en el código de bloque), y el
 * menú `⋯` de la semana. (La programación diaria, que se abre con clic en el
 * encabezado del día, tiene su propio estado — ver `useProgramaDiario`.)
 */
import { useState } from "react";

export function useEdicionContextual() {
  const [anotEditar, setAnotEditar] = useState<{ lunes: string; bloqueId: string; dia: number } | null>(
    null,
  );
  const [filaEditar, setFilaEditar] = useState<string | null>(null); // bloqueId
  const [menuSemana, setMenuSemana] = useState<{ lunes: string; x: number; y: number } | null>(null);

  return {
    anotEditar,
    setAnotEditar,
    filaEditar,
    setFilaEditar,
    menuSemana,
    setMenuSemana,
  };
}

export type UseEdicionContextualResult = ReturnType<typeof useEdicionContextual>;
