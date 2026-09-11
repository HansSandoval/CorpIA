/**
 * Estado de la programación diaria de un día concreto. Los turnos son
 * **fijos** — siempre los 24 de `TURNOS_FIJOS`, en ese orden; no se agregan,
 * quitan ni cambian de hora. Lo único que edita el operario es qué bloque va
 * en cada turno×sector (a mano, o con el automático). Ver
 * PLANIFICACION_DISEÑO.md (programa diario) y `@/lib/programaDiario` (motor
 * puro del automático).
 *
 * Si el día no tiene programa guardado todavía, se parte de lo que ya quedó
 * planificado esa semana en la grilla (mismos bloques del día, repartidos en
 * los 24 turnos) en vez de partir vacío — `bloquesPorSectorDia`.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { api, TURNOS_FIJOS } from "@/api";
import { useAsync } from "@/lib/useAsync";

export interface TurnoEditor {
  orden: number;
  horaInicio: string;
  bloques: string[];
}

const turnosVacios = (): TurnoEditor[] =>
  TURNOS_FIJOS.map((horaInicio, orden) => ({ orden, horaInicio, bloques: [] }));

export function useProgramaDiario(campoId: string, fecha: string, bloquesPorSectorDia?: Record<string, string[]>) {
  const q = useAsync(() => api.programaDiario(campoId, fecha), [campoId, fecha]);
  const [turnos, setTurnos] = useState<TurnoEditor[]>(turnosVacios());
  const [avisos, setAvisos] = useState<string[]>([]);
  const [guardando, setGuardando] = useState(false);
  const [generando, setGenerando] = useState(false);
  const [guardadoOk, setGuardadoOk] = useState<boolean | null>(null);

  // Última prop recibida, leída solo cuando el efecto de abajo dispara (al
  // cargar el día) — así un cambio del plan semanal en segundo plano no pisa
  // ediciones manuales ya en curso en este popover.
  const bloquesPorSectorDiaRef = useRef(bloquesPorSectorDia);
  bloquesPorSectorDiaRef.current = bloquesPorSectorDia;

  useEffect(() => {
    if (!q.data) return;
    setAvisos([]);
    setGuardadoOk(null);
    const inicial = bloquesPorSectorDiaRef.current;
    if (q.data.guardado || !inicial || Object.keys(inicial).length === 0) {
      setTurnos(q.data.turnos);
      return;
    }
    setGenerando(true);
    api
      .programaDiarioAuto(campoId, { fecha, bloquesPorSector: inicial })
      .then((res) => {
        setTurnos(res.turnos.map((t) => ({ ...t, horaInicio: TURNOS_FIJOS[t.orden] })));
        setAvisos(res.avisos);
      })
      .catch(() => setTurnos(q.data!.turnos))
      .finally(() => setGenerando(false));
  }, [q.data, campoId, fecha]);

  /** Asigna `codigo` al turno `orden` (reemplaza lo que hubiera de ese sector). */
  const asignarBloque = useCallback((orden: number, codigo: string, sectorDe: (c: string) => string) => {
    setTurnos((cur) =>
      cur.map((t) => {
        if (t.orden !== orden) return t;
        const sector = sectorDe(codigo);
        const sinSector = t.bloques.filter((c) => sectorDe(c) !== sector);
        return { ...t, bloques: [...sinSector, codigo] };
      }),
    );
  }, []);

  const quitarBloque = useCallback((orden: number, codigo: string) => {
    setTurnos((cur) =>
      cur.map((t) => (t.orden === orden ? { ...t, bloques: t.bloques.filter((c) => c !== codigo) } : t)),
    );
  }, []);

  /** Mueve un bloque de un turno a otro (drag & drop) — mismo sector siempre. */
  const moverBloque = useCallback(
    (codigo: string, deOrden: number, aOrden: number, sectorDe: (c: string) => string) => {
      if (deOrden === aOrden) return;
      setTurnos((cur) => {
        const sector = sectorDe(codigo);
        return cur.map((t) => {
          if (t.orden === deOrden) return { ...t, bloques: t.bloques.filter((c) => c !== codigo) };
          if (t.orden === aOrden) {
            const sinSector = t.bloques.filter((c) => sectorDe(c) !== sector);
            return { ...t, bloques: [...sinSector, codigo] };
          }
          return t;
        });
      });
    },
    [],
  );

  /**
   * Saca un bloque de este día y lo manda al mismo turno (misma hora) del
   * día `fechaDestino`. El día destino no tiene popover abierto, así que se
   * guarda de una en el servidor; este día solo queda marcado localmente —
   * como cualquier otra edición manual — hasta que se presione "guardar".
   */
  const moverAOtroDia = useCallback(
    async (codigo: string, deOrden: number, fechaDestino: string, sectorDe: (c: string) => string) => {
      if (!fechaDestino || fechaDestino === fecha) return;
      setTurnos((cur) =>
        cur.map((t) => (t.orden === deOrden ? { ...t, bloques: t.bloques.filter((c) => c !== codigo) } : t)),
      );
      try {
        const sector = sectorDe(codigo);
        const destino = await api.programaDiario(campoId, fechaDestino);
        const turnosDestino = destino.turnos.map((t) =>
          t.orden === deOrden
            ? { orden: t.orden, bloques: [...t.bloques.filter((c) => sectorDe(c) !== sector), codigo] }
            : { orden: t.orden, bloques: t.bloques },
        );
        await api.guardarProgramaDiario(campoId, { fecha: fechaDestino, turnos: turnosDestino });
        setAvisos((a) => [...a, `${codigo} movido a ${fechaDestino}, mismo turno (${TURNOS_FIJOS[deOrden]}).`]);
      } catch {
        setAvisos((a) => [...a, `No se pudo mover ${codigo} a ${fechaDestino} — reintenta.`]);
      }
    },
    [campoId, fecha],
  );

  const guardar = useCallback(async () => {
    setGuardando(true);
    try {
      const res = await api.guardarProgramaDiario(campoId, {
        fecha,
        turnos: turnos.map(({ orden, bloques }) => ({ orden, bloques })),
      });
      setTurnos(res.turnos);
      setGuardadoOk(true);
    } catch {
      setGuardadoOk(false);
    } finally {
      setGuardando(false);
    }
  }, [campoId, fecha, turnos]);

  const generarAuto = useCallback(
    async (bloquesPorSector: Record<string, string[]>) => {
      setGenerando(true);
      try {
        const res = await api.programaDiarioAuto(campoId, { fecha, bloquesPorSector });
        setTurnos(res.turnos.map((t) => ({ ...t, horaInicio: TURNOS_FIJOS[t.orden] })));
        setAvisos(res.avisos);
        setGuardadoOk(null);
      } finally {
        setGenerando(false);
      }
    },
    [campoId, fecha],
  );

  return {
    cargando: q.loading,
    turnos,
    avisos,
    guardando,
    generando,
    guardadoOk,
    asignarBloque,
    quitarBloque,
    moverBloque,
    moverAOtroDia,
    guardar,
    generarAuto,
  };
}

export type UseProgramaDiarioResult = ReturnType<typeof useProgramaDiario>;
