/**
 * Estado de la programación diaria de un día concreto. Son siempre 24 turnos,
 * uno por hora exacta (`TURNOS_BASE`); no se agregan ni quitan, pero la hora
 * de cada uno se puede cambiar (`cambiarHora`) y se guarda con el día. El
 * operario edita además qué bloque va en cada turno×sector (a mano, o con el
 * automático). Ver PLANIFICACION_DISEÑO.md (programa diario) y
 * `@/lib/programaDiario` (motor puro del automático y reglas de las horas).
 *
 * Si el día no tiene programa guardado todavía, se parte de lo que ya quedó
 * planificado esa semana en la grilla (mismos bloques del día, repartidos en
 * los 24 turnos) en vez de partir vacío — `bloquesPorSectorFecha(fecha)`.
 * La misma función sirve para sembrar el día DESTINO al mover un riego hacia
 * otro día sin programa propio (`moverAOtroDia`) — si no, ese día quedaba
 * guardado con solo el riego movido y perdía el resto de lo planificado esa
 * semana. `onMoverEntreDias` refleja el traspaso en la planilla semanal.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { api, NOTA_PROGRAMA_DIARIO_DEFECTO, SIN_GUARDAR, TURNOS_BASE, type ProgramaDiario } from "@/api";
import { ApiError } from "@/api/client";
import { ordenarPorHora } from "@/lib/programaDiario";
import { fechaLarga } from "@/lib/semana";
import { useAsync } from "@/lib/useAsync";
import { useCampo } from "@/context/CampoProvider";

export interface TurnoEditor {
  orden: number;
  horaInicio: string;
  bloques: string[];
}

/** Lo que se compara para saber si hay algo sin guardar. */
const firmaDe = (turnos: TurnoEditor[], nota: string) =>
  JSON.stringify([turnos.map((t) => [t.orden, t.horaInicio, [...t.bloques].sort()]), nota]);

const versionDe = (p: ProgramaDiario) => p.actualizadoEn ?? (p.guardado ? undefined : SIN_GUARDAR);

const turnosVacios = (): TurnoEditor[] =>
  TURNOS_BASE.map((horaInicio, orden) => ({ orden, horaInicio, bloques: [] }));

export function useProgramaDiario(
  campoId: string,
  fecha: string,
  bloquesPorSectorFecha?: (fecha: string) => Record<string, string[]>,
  onMoverEntreDias?: (codigo: string, deFecha: string, aFecha: string) => void,
) {
  // `intento`: permite volver a pedir el día si falló. Mientras falla NO se muestra una tabla vacía editable: guardarla
  // pisaría con un programa en blanco el que ya existe en el servidor.
  const [intento, setIntento] = useState(0);
  const q = useAsync(() => api.programaDiario(campoId, fecha), [campoId, fecha, intento]);
  // Sin permiso de edición se puede ver el programa (incluido el automático
  // propuesto) pero no modificarlo ni guardarlo.
  const { soloLectura } = useCampo();
  const [turnos, setTurnos] = useState<TurnoEditor[]>(turnosVacios());
  const [nota, setNota] = useState(NOTA_PROGRAMA_DIARIO_DEFECTO);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [guardando, setGuardando] = useState(false);
  const [generando, setGenerando] = useState(false);
  const [guardadoOk, setGuardadoOk] = useState<boolean | null>(null);
  /** Otra persona guardó este día después de que se abrió: hay que cargar lo suyo antes de guardar. */
  const [choco, setChoco] = useState(false);
  /** Cómo quedó lo último cargado o guardado (null = todavía nada). */
  const [firma, setFirma] = useState<string | null>(null);
  const version = useRef<string | undefined>(undefined);
  const sucio = !soloLectura && firma !== null && firmaDe(turnos, nota) !== firma;
  const recibir = (p: ProgramaDiario) => {
    version.current = versionDe(p);
    setTurnos(p.turnos);
    setNota(p.nota ?? NOTA_PROGRAMA_DIARIO_DEFECTO);
    setFirma(firmaDe(p.turnos, p.nota ?? NOTA_PROGRAMA_DIARIO_DEFECTO));
  };
  // Horas vigentes de los turnos, para pedir el automático y para rotular avisos.
  const turnosRef = useRef(turnos);
  turnosRef.current = turnos;

  // Últimas props recibidas, leídas solo cuando hace falta (al cargar el día,
  // o al mover hacia otro) — así un cambio del plan semanal en segundo plano
  // no pisa ediciones manuales ya en curso en este popover.
  const bloquesPorSectorFechaRef = useRef(bloquesPorSectorFecha);
  bloquesPorSectorFechaRef.current = bloquesPorSectorFecha;
  const onMoverEntreDiasRef = useRef(onMoverEntreDias);
  onMoverEntreDiasRef.current = onMoverEntreDias;

  useEffect(() => {
    if (!q.data) return;
    setAvisos([]);
    setGuardadoOk(null);
    setChoco(false);
    const dia = q.data;
    recibir(dia);
    const inicial = bloquesPorSectorFechaRef.current?.(fecha);
    if (dia.guardado || !inicial || Object.keys(inicial).length === 0) return;
    let vivo = true;
    setGenerando(true);
    const horas = dia.turnos.map((t) => t.horaInicio);
    api
      .programaDiarioAuto(campoId, { fecha, bloquesPorSector: inicial, horas })
      .then((res) => {
        if (!vivo) return;
        // Es una propuesta, no un cambio de la persona: cerrar sin guardarla no pierde nada.
        recibir({ ...dia, turnos: res.turnos.map((t) => ({ ...t, horaInicio: horas[t.orden] })) });
        setAvisos(res.avisos);
      })
      .catch(() => undefined)
      .finally(() => vivo && setGenerando(false));
    return () => {
      vivo = false;
    };
  }, [q.data, campoId, fecha]);

  /** Asigna `codigo` al turno `orden` (reemplaza lo que hubiera de ese sector). */
  const asignarBloque = useCallback((orden: number, codigo: string, sectorDe: (c: string) => string) => {
    if (soloLectura) return;
    setTurnos((cur) =>
      cur.map((t) => {
        if (t.orden !== orden) return t;
        const sector = sectorDe(codigo);
        const sinSector = t.bloques.filter((c) => sectorDe(c) !== sector);
        return { ...t, bloques: [...sinSector, codigo] };
      }),
    );
  }, [soloLectura]);

  const quitarBloque = useCallback((orden: number, codigo: string) => {
    if (soloLectura) return;
    setTurnos((cur) =>
      cur.map((t) => (t.orden === orden ? { ...t, bloques: t.bloques.filter((c) => c !== codigo) } : t)),
    );
  }, [soloLectura]);

  /** Mueve un bloque de un turno a otro (drag & drop) — mismo sector siempre. */
  const moverBloque = useCallback(
    (codigo: string, deOrden: number, aOrden: number, sectorDe: (c: string) => string) => {
      if (deOrden === aOrden || soloLectura) return;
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
    [soloLectura],
  );

  /**
   * Saca un bloque de este día y lo manda al mismo turno (misma hora) del
   * día `fechaDestino`. Los dos días se guardan juntos en el servidor (o
   * ninguno): si solo se guardara el destino y este se cerrara sin guardar, el
   * bloque quedaría en los dos. Lo demás que se haya editado en este día se
   * guarda también.
   *
   * Si el destino todavía no tiene programa propio guardado, no se puede
   * partir de sus turnos vacíos y ponerle solo el riego movido encima — eso
   * lo dejaría guardado con SOLO ese riego, perdiendo el resto de lo
   * planificado esa semana para ese día (quedaba "guardado: true" y el
   * auto-relleno nunca se volvía a disparar). Por eso primero se siembra con
   * `bloquesPorSectorFecha(fechaDestino)`, igual que si se abriera desde
   * cero, y recién ahí se agrega el riego movido.
   */
  const moverAOtroDia = useCallback(
    async (codigo: string, deOrden: number, fechaDestino: string, sectorDe: (c: string) => string) => {
      if (!fechaDestino || fechaDestino === fecha || soloLectura) return;
      const destinoTexto = fechaLarga(fechaDestino);
      setGuardando(true);
      try {
        const sector = sectorDe(codigo);
        const destino = await api.programaDiario(campoId, fechaDestino);
        let turnosBase = destino.turnos;
        if (!destino.guardado) {
          const inicialDestino = bloquesPorSectorFechaRef.current?.(fechaDestino);
          if (inicialDestino && Object.keys(inicialDestino).length > 0) {
            const horas = destino.turnos.map((t) => t.horaInicio);
            const auto = await api.programaDiarioAuto(campoId, { fecha: fechaDestino, bloquesPorSector: inicialDestino, horas });
            turnosBase = auto.turnos.map((t) => ({ orden: t.orden, horaInicio: horas[t.orden], bloques: t.bloques }));
          }
        }
        const turnosDestino = turnosBase.map((t) =>
          t.orden === deOrden
            ? { orden: t.orden, horaInicio: t.horaInicio, bloques: [...t.bloques.filter((c) => sectorDe(c) !== sector), codigo] }
            : { orden: t.orden, horaInicio: t.horaInicio, bloques: t.bloques },
        );
        const turnosOrigen = turnosRef.current.map(({ orden, horaInicio, bloques }) => ({
          orden,
          horaInicio,
          bloques: orden === deOrden ? bloques.filter((c) => c !== codigo) : bloques,
        }));
        const [origen] = await api.guardarProgramaDias(campoId, [
          { fecha, turnos: turnosOrigen, nota, siVersion: version.current },
          { fecha: fechaDestino, turnos: turnosDestino, siVersion: versionDe(destino) },
        ]);
        recibir(origen);
        setGuardadoOk(true);
        onMoverEntreDiasRef.current?.(codigo, fecha, fechaDestino);
        const hora = turnosBase.find((t) => t.orden === deOrden)?.horaInicio ?? "";
        setAvisos((a) => [...a, `${codigo} movido al ${destinoTexto}, mismo turno (${hora}).`]);
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) setChoco(true);
        setAvisos((a) => [...a, `No se pudo mover ${codigo} al ${destinoTexto}: no cambió ninguno de los dos días.`]);
      } finally {
        setGuardando(false);
      }
    },
    [campoId, fecha, nota, soloLectura],
  );

  /**
   * Cambia la hora de un turno ("HH:MM"). Los turnos quedan siempre en orden de
   * hora (con sus bloques), y dos turnos no pueden tener la misma hora.
   * Devuelve si se aplicó.
   */
  const cambiarHora = useCallback(
    (orden: number, hora: string): boolean => {
      if (soloLectura) return false;
      const actual = turnosRef.current;
      const turno = actual.find((t) => t.orden === orden);
      if (!turno || turno.horaInicio === hora) return false;
      if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) {
        setAvisos((a) => [...a, `"${hora}" no es una hora válida (HH:MM).`]);
        return false;
      }
      if (actual.some((t) => t.horaInicio === hora)) {
        setAvisos((a) => [...a, `Ya hay un turno a las ${hora} — cada turno necesita su propia hora.`]);
        return false;
      }
      setTurnos(ordenarPorHora(actual.map((t) => (t.orden === orden ? { ...t, horaInicio: hora } : t))));
      setGuardadoOk(null);
      return true;
    },
    [soloLectura],
  );

  const guardar = useCallback(async () => {
    if (soloLectura) return;
    setGuardando(true);
    try {
      const res = await api.guardarProgramaDiario(campoId, {
        fecha,
        turnos: turnos.map(({ orden, horaInicio, bloques }) => ({ orden, horaInicio, bloques })),
        nota,
        siVersion: version.current,
      });
      recibir(res);
      setGuardadoOk(true);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) setChoco(true);
      setGuardadoOk(false);
    } finally {
      setGuardando(false);
    }
  }, [campoId, fecha, turnos, nota, soloLectura]);

  const generarAuto = useCallback(
    async (bloquesPorSector: Record<string, string[]>) => {
      setGenerando(true);
      try {
        const horas = turnosRef.current.map((t) => t.horaInicio);
        const res = await api.programaDiarioAuto(campoId, { fecha, bloquesPorSector, horas });
        setTurnos(res.turnos.map((t) => ({ ...t, horaInicio: horas[t.orden] })));
        setAvisos(res.avisos);
        setGuardadoOk(null);
      } catch {
        setAvisos(["No se pudo generar el automático — reintenta."]);
      } finally {
        setGenerando(false);
      }
    },
    [campoId, fecha],
  );

  return {
    cargando: q.loading,
    errorCarga: q.error ? "No se pudo cargar el programa de este día." : null,
    recargar: () => setIntento((i) => i + 1),
    turnos,
    nota,
    setNota,
    avisos,
    guardando,
    generando,
    guardadoOk,
    sucio,
    choco,
    asignarBloque,
    quitarBloque,
    moverBloque,
    moverAOtroDia,
    cambiarHora,
    guardar,
    generarAuto,
  };
}

export type UseProgramaDiarioResult = ReturnType<typeof useProgramaDiario>;
