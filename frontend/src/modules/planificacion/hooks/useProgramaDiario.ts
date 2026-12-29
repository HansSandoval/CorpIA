/**
 * Estado de la programación diaria de un día concreto. Son siempre 24 turnos
 * de una hora desde `inicio`; no se agregan ni quitan, pero se puede cambiar a
 * qué hora parte el día (`cambiarInicio`) y la hora de cada uno (`cambiarHora`).
 * El operario edita además qué bloque va en cada turno×sector (a mano, o con el
 * automático); un bloque se repite tantas horas seguidas como riega. Ver PLANIFICACION_DISEÑO.md (programa diario) y
 * `@/lib/programaDiario` (motor puro del automático y reglas de las horas).
 *
 * Si el día no tiene programa guardado todavía, se parte de lo que ya quedó
 * planificado esa semana en la grilla (mismos bloques del día, repartidos en
 * los 24 turnos) en vez de partir vacío — `planDeFecha(fecha)`.
 * La misma función sirve para sembrar el día DESTINO al mover un riego hacia
 * otro día sin programa propio (`moverAOtroDia`) — si no, ese día quedaba
 * guardado con solo el riego movido y perdía el resto de lo planificado esa
 * semana. `onMoverEntreDias` refleja el traspaso en la planilla semanal.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, CAUDAL_MAX_LS, INICIO_DIA, NOTA_PROGRAMA_DIARIO_DEFECTO, SIN_GUARDAR, type Bloque, type ProgramaDiario } from "@/api";
import { ApiError } from "@/api/client";
import { horasDesde, ordenarPorHora, turnosDeRiego } from "@/lib/programaDiario";
import { buscarLugar, horasPuestas, libresDesde, moverRiego, ponerRiego, quitarRiego, tramoDe } from "@/lib/riegosDia";
import { fechaLarga } from "@/lib/semana";
import { useAsync } from "@/lib/useAsync";
import { useCampo } from "@/context/CampoProvider";

export interface TurnoEditor {
  orden: number;
  horaInicio: string;
  bloques: string[];
}

/** Lo planificado para un día en la grilla semanal. */
export interface PlanDeFecha {
  bloquesPorSector: Record<string, string[]>;
  horasPorBloque: Record<string, number>;
}
const hayPlan = (p: PlanDeFecha | undefined): p is PlanDeFecha => !!p && Object.keys(p.bloquesPorSector).length > 0;

/** Lo que se compara para saber si hay algo sin guardar. */
const firmaDe = (turnos: TurnoEditor[], nota: string, inicio: string | null) =>
  JSON.stringify([inicio, turnos.map((t) => [t.orden, t.horaInicio, [...t.bloques].sort()]), nota]);

const versionDe = (p: ProgramaDiario) => p.actualizadoEn ?? (p.guardado ? undefined : SIN_GUARDAR);

const turnosVacios = (): TurnoEditor[] =>
  horasDesde(INICIO_DIA).map((horaInicio, orden) => ({ orden, horaInicio, bloques: [] }));

export function useProgramaDiario(
  campoId: string,
  fecha: string,
  bloques: Bloque[],
  planDeFecha?: (fecha: string) => PlanDeFecha,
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
  /** Hora en que parte el día; null = guardado con el formato anterior. */
  const [inicio, setInicio] = useState<string | null>(INICIO_DIA);
  /** Hora a la que termina el riego del día anterior (o la de siempre). */
  const [partida, setPartida] = useState(INICIO_DIA);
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
  const sucio = !soloLectura && firma !== null && firmaDe(turnos, nota, inicio) !== firma;
  const recibir = (p: ProgramaDiario) => {
    version.current = versionDe(p);
    setTurnos(p.turnos);
    setInicio(p.inicio);
    setPartida(p.partida);
    setNota(p.nota ?? NOTA_PROGRAMA_DIARIO_DEFECTO);
    setFirma(firmaDe(p.turnos, p.nota ?? NOTA_PROGRAMA_DIARIO_DEFECTO, p.inicio));
  };
  // Horas vigentes de los turnos, para pedir el automático y para rotular avisos.
  const turnosRef = useRef(turnos);
  turnosRef.current = turnos;

  const porCodigo = useMemo(() => new Map(bloques.map((b) => [b.codigo, b])), [bloques]);
  const sectorDe = useCallback((codigo: string) => porCodigo.get(codigo)?.sector ?? "", [porCodigo]);
  const caudalDe = useCallback((codigo: string) => porCodigo.get(codigo)?.caudalLs ?? 0, [porCodigo]);
  /** Horas seguidas que debería regar un bloque ese día: las planificadas o, si no está en el plan, su riego normal. */
  const horasDeRiego = (codigo: string, plan: PlanDeFecha | undefined) =>
    turnosDeRiego(plan?.horasPorBloque[codigo] || porCodigo.get(codigo)?.horasNormales || 1);
  const avisar = (texto: string) => setAvisos((a) => [...a.filter((x) => x !== texto), texto]);

  // Últimas props recibidas, leídas solo cuando hace falta (al cargar el día,
  // o al mover hacia otro) — así un cambio del plan semanal en segundo plano
  // no pisa ediciones manuales ya en curso en este popover.
  const planDeFechaRef = useRef(planDeFecha);
  planDeFechaRef.current = planDeFecha;
  const onMoverEntreDiasRef = useRef(onMoverEntreDias);
  onMoverEntreDiasRef.current = onMoverEntreDias;

  useEffect(() => {
    if (!q.data) return;
    setAvisos([]);
    setGuardadoOk(null);
    setChoco(false);
    const dia = q.data;
    recibir(dia);
    const inicial = planDeFechaRef.current?.(fecha);
    if (dia.guardado || !hayPlan(inicial)) return;
    let vivo = true;
    setGenerando(true);
    const horas = dia.turnos.map((t) => t.horaInicio);
    api
      .programaDiarioAuto(campoId, { fecha, ...inicial, horas })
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

  /** Pone `codigo` desde el turno `orden`: las horas que le faltan del día (o una más), hasta donde esté libre. */
  const asignarBloque = (orden: number, codigo: string) => {
    if (soloLectura) return;
    setTurnos((cur) => {
      const faltan = horasDeRiego(codigo, planDeFechaRef.current?.(fecha)) - (horasPuestas(cur).get(codigo) ?? 0);
      return ponerRiego(cur, codigo, orden, Math.min(Math.max(1, faltan), libresDesde(cur, codigo, orden, sectorDe)));
    });
  };

  /** Saca un riego del día: todas sus horas o solo la de ese turno. */
  const quitarBloque = (orden: number, codigo: string, soloEsaHora: boolean) => {
    if (soloLectura) return;
    setTurnos((cur) =>
      soloEsaHora
        ? cur.map((t) => (t.orden === orden ? { ...t, bloques: t.bloques.filter((c) => c !== codigo) } : t))
        : quitarRiego(cur, codigo, orden),
    );
  };

  /** Mueve un riego completo a otra hora (drag & drop) — mismo sector siempre. */
  const moverBloque = (codigo: string, deOrden: number, aOrden: number) => {
    if (deOrden === aOrden || soloLectura) return;
    const nuevos = moverRiego(turnosRef.current, codigo, deOrden, aOrden, sectorDe);
    if (nuevos) setTurnos(nuevos);
    else avisar(`${codigo}: no caben sus ${tramoDe(turnosRef.current, codigo, deOrden).n} h seguidas a esa hora.`);
  };

  /**
   * Saca un riego de este día y lo manda completo al día `fechaDestino`, a la
   * misma hora si está libre (si no, a la primera donde quepa). Los dos días se guardan juntos en el servidor (o
   * ninguno): si solo se guardara el destino y este se cerrara sin guardar, el
   * bloque quedaría en los dos. Lo demás que se haya editado en este día se
   * guarda también.
   *
   * Si el destino todavía no tiene programa propio guardado, no se puede
   * partir de sus turnos vacíos y ponerle solo el riego movido encima — eso
   * lo dejaría guardado con SOLO ese riego, perdiendo el resto de lo
   * planificado esa semana para ese día (quedaba "guardado: true" y el
   * auto-relleno nunca se volvía a disparar). Por eso primero se siembra con
   * `planDeFecha(fechaDestino)`, igual que si se abriera desde
   * cero, y recién ahí se agrega el riego movido.
   */
  const moverAOtroDia = useCallback(
    async (codigo: string, deOrden: number, fechaDestino: string) => {
      if (!fechaDestino || fechaDestino === fecha || soloLectura) return;
      const destinoTexto = fechaLarga(fechaDestino);
      setGuardando(true);
      try {
        const { n } = tramoDe(turnosRef.current, codigo, deOrden);
        const destino = await api.programaDiario(campoId, fechaDestino);
        let turnosBase = destino.turnos;
        if (!destino.guardado) {
          const plan = planDeFechaRef.current?.(fechaDestino);
          if (hayPlan(plan)) {
            const horas = destino.turnos.map((t) => t.horaInicio);
            const auto = await api.programaDiarioAuto(campoId, { fecha: fechaDestino, ...plan, horas });
            turnosBase = auto.turnos.map((t) => ({ orden: t.orden, horaInicio: horas[t.orden], bloques: t.bloques }));
          }
        }
        if (turnosBase.some((t) => t.bloques.includes(codigo))) {
          avisar(`${codigo} ya riega el ${destinoTexto}: no se movió.`);
          return;
        }
        const hora = turnosRef.current[tramoDe(turnosRef.current, codigo, deOrden).desde].horaInicio;
        const lugar = buscarLugar(turnosBase, codigo, n, hora, sectorDe, caudalDe, CAUDAL_MAX_LS);
        if (lugar === null) {
          avisar(`El ${destinoTexto} no tiene ${n} h seguidas libres en el sector ${sectorDe(codigo)}: ${codigo} no se movió.`);
          return;
        }
        const turnosDestino = ponerRiego(turnosBase, codigo, lugar, n).map(({ orden, horaInicio, bloques }) => ({ orden, horaInicio, bloques }));
        const turnosOrigen = quitarRiego(turnosRef.current, codigo, deOrden).map(({ orden, horaInicio, bloques }) => ({ orden, horaInicio, bloques }));
        const [origen] = await api.guardarProgramaDias(campoId, [
          { fecha, inicio, turnos: turnosOrigen, nota, siVersion: version.current },
          { fecha: fechaDestino, inicio: destino.inicio, turnos: turnosDestino, siVersion: versionDe(destino) },
        ]);
        recibir(origen);
        setGuardadoOk(true);
        onMoverEntreDiasRef.current?.(codigo, fecha, fechaDestino);
        avisar(`${codigo} movido al ${destinoTexto}, a las ${turnosDestino[lugar].horaInicio}.`);
      } catch (e) {
        if (e instanceof ApiError && e.status === 409) setChoco(true);
        avisar(`No se pudo mover ${codigo} al ${destinoTexto}: no cambió ninguno de los dos días.`);
      } finally {
        setGuardando(false);
      }
    },
    [campoId, fecha, nota, inicio, soloLectura, sectorDe, caudalDe],
  );

  /** Cambia a qué hora parte el día: todo el programa se corre con él. */
  const cambiarInicio = useCallback(
    (hora: string): boolean => {
      if (soloLectura || !/^([01]\d|2[0-3]):[0-5]\d$/.test(hora)) return false;
      const horas = horasDesde(hora);
      setInicio(hora);
      setTurnos((cur) => cur.map((t) => ({ ...t, horaInicio: horas[t.orden] })));
      setGuardadoOk(null);
      return true;
    },
    [soloLectura],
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
        avisar(`"${hora}" no es una hora válida (HH:MM).`);
        return false;
      }
      if (actual.some((t) => t.horaInicio === hora)) {
        avisar(`Ya hay un turno a las ${hora} — cada turno necesita su propia hora.`);
        return false;
      }
      const nuevos = ordenarPorHora(actual.map((t) => (t.orden === orden ? { ...t, horaInicio: hora } : t)), inicio);
      // Una hora antes del inicio es la madrugada siguiente: el riego se iría al final del día sin que se note.
      if (turno.bloques.length && nuevos.findIndex((t) => t.horaInicio === hora) !== orden) {
        avisar(`Las ${hora} no van entre los turnos vecinos: mueve el bloque o cambia a qué hora parte el día.`);
        return false;
      }
      setTurnos(nuevos);
      setGuardadoOk(null);
      return true;
    },
    [soloLectura, inicio],
  );

  const guardar = useCallback(async () => {
    if (soloLectura) return;
    setGuardando(true);
    try {
      const res = await api.guardarProgramaDiario(campoId, {
        fecha,
        inicio,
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
  }, [campoId, fecha, inicio, turnos, nota, soloLectura]);

  /** Rearma el día con esos bloques, cada uno con sus horas. Un día con el formato anterior pasa a partir a su hora. */
  const generarAuto = async (codigos: string[]) => {
    setGenerando(true);
    try {
      const plan = planDeFechaRef.current?.(fecha);
      const parte = inicio ?? partida;
      const horas = inicio === null ? horasDesde(parte) : turnosRef.current.map((t) => t.horaInicio);
      const bloquesPorSector: Record<string, string[]> = {};
      const horasPorBloque: Record<string, number> = {};
      for (const c of codigos) {
        (bloquesPorSector[sectorDe(c)] ??= []).push(c);
        horasPorBloque[c] = horasDeRiego(c, plan);
      }
      const res = await api.programaDiarioAuto(campoId, { fecha, bloquesPorSector, horasPorBloque, horas });
      setInicio(parte);
      setTurnos(res.turnos.map((t) => ({ ...t, horaInicio: horas[t.orden] })));
      setAvisos(res.avisos);
      setGuardadoOk(null);
    } catch {
      setAvisos(["No se pudo generar el automático — reintenta."]);
    } finally {
      setGenerando(false);
    }
  };

  return {
    cargando: q.loading,
    errorCarga: q.error ? "No se pudo cargar el programa de este día." : null,
    recargar: () => setIntento((i) => i + 1),
    turnos,
    inicio,
    partida,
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
    cambiarInicio,
    guardar,
    generarAuto,
  };
}

export type UseProgramaDiarioResult = ReturnType<typeof useProgramaDiario>;
