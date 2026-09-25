/**
 * Capacidad de turnos por sector y día: horas de turno manual disponibles
 * (personal en planta, editable 8-24) menos horas que hay que regar ese
 * sector ese día (suma de horas de todos sus bloques en la planilla
 * semanal). Si da negativo, ese sector ese día necesita más horas que las
 * que el turno normal alcanza a cubrir — hay que sumar otro turno.
 *
 * Panel aparte (no una fila más en la planilla de bloques): mismos días que
 * las semanas visibles, una fila por sector. La "hora disponible" es dato
 * nuevo por sector×día — si nadie la ha escrito a mano se asume
 * `HORAS_DISPONIBLES_DEFECTO` (8h) para el cálculo, mostrado como reemplazo
 * (placeholder), no como valor guardado.
 */
import { X } from "lucide-react";
import { FONT_DISPLAY, FONT_MONO, FONT_SANS, T } from "@/design/tokens";
import { HORAS_DISPONIBLES_DEFECTO, type Bloque, type PlanSemana } from "@/api";
import { etiquetaDiaCorta, esFinde, type Semana } from "@/lib/semana";
import type { Grupo } from "./planUtils";

export function CapacidadTurnosModal({
  semanas,
  sectores,
  planes,
  setHorasDisponibles,
  onCerrar,
}: {
  semanas: Semana[];
  sectores: Grupo[];
  planes: Record<string, PlanSemana>;
  setHorasDisponibles: (lunes: string, sector: string, dia: number, val: number | null) => void;
  onCerrar: () => void;
}) {
  const dias = semanas.flatMap((s) => s.dias.map((fecha, idx) => ({ fecha, lunes: s.lunes, idx })));

  const porRegar = (bloques: Bloque[], lunes: string, idx: number): number => {
    const p = planes[lunes];
    if (!p) return 0;
    let total = 0;
    for (const b of bloques) total += p.horas[b.id]?.[idx] ?? 0;
    return Math.round(total * 100) / 100;
  };

  return (
    <div
      onClick={onCerrar}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(21,33,63,0.35)",
        display: "grid",
        placeItems: "center",
        zIndex: 50,
        padding: 20,
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          background: T.surface,
          border: `1px solid ${T.line}`,
          borderRadius: 6,
          width: "min(1100px, 100%)",
          maxHeight: "90vh",
          overflow: "auto",
          boxShadow: "0 20px 50px rgba(21,33,63,0.25)",
        }}
      >
        <header
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "14px 18px",
            borderBottom: `1px solid ${T.lineSoft}`,
            position: "sticky",
            top: 0,
            background: T.surface,
            zIndex: 2,
          }}
        >
          <div>
            <div style={{ fontFamily: FONT_DISPLAY, fontSize: 14, fontWeight: 600, color: T.ink }}>
              Capacidad de turnos
            </div>
            <div style={{ fontFamily: FONT_MONO, fontSize: 10.5, color: T.muted, marginTop: 2 }}>
              horas de turno disponibles (editable, 8–24) − horas a regar ese sector ese día · en rojo: falta
              contratar otro turno
            </div>
          </div>
          <button onClick={onCerrar} style={{ border: "none", background: "none", cursor: "pointer", color: T.muted }}>
            <X size={18} />
          </button>
        </header>

        <div style={{ overflowX: "auto", padding: "6px 18px 18px" }}>
          <table style={{ borderCollapse: "collapse" }}>
            <thead>
              <tr>
                <th style={th("left", true)}>Sector</th>
                {dias.map((d) => {
                  const { dia, num } = etiquetaDiaCorta(d.fecha);
                  return (
                    <th key={d.fecha} style={{ ...th("center", !esFinde(d.fecha)) }}>
                      {dia} {num}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {sectores.map((g) => (
                <tr key={g.sector}>
                  <td style={{ ...td(true), fontWeight: 600 }}>sector {g.sector}</td>
                  {dias.map((d) => {
                    const disponible = planes[d.lunes]?.horasDisponiblesPorSector[g.sector]?.[d.idx] ?? null;
                    const efectivo = disponible ?? HORAS_DISPONIBLES_DEFECTO;
                    const regar = porRegar(g.bloques, d.lunes, d.idx);
                    const diff = Math.round((efectivo - regar) * 10) / 10;
                    const falta = diff < 0;
                    return (
                      <td key={d.fecha} style={td(!esFinde(d.fecha))}>
                        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                          <input
                            type="number"
                            min={8}
                            max={24}
                            step={0.5}
                            value={disponible ?? ""}
                            placeholder={String(HORAS_DISPONIBLES_DEFECTO)}
                            onChange={(e) => {
                              const v = e.target.value.trim();
                              setHorasDisponibles(d.lunes, g.sector, d.idx, v === "" ? null : Number(v));
                            }}
                            title="horas de turno disponibles ese sector ese día (editable)"
                            style={{
                              width: 34,
                              border: `1px solid ${T.lineSoft}`,
                              borderRadius: 2,
                              textAlign: "center",
                              fontFamily: FONT_MONO,
                              fontSize: 10.5,
                              color: T.ink,
                              padding: "2px 1px",
                              background: T.surface,
                            }}
                          />
                          <span
                            title={`riega ${regar}h de ${efectivo}h disponibles`}
                            style={{
                              fontFamily: FONT_MONO,
                              fontSize: 11,
                              fontWeight: 700,
                              color: falta ? T.alert : T.crop,
                              minWidth: 26,
                            }}
                          >
                            {diff > 0 ? "+" : ""}
                            {diff}
                          </span>
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function th(align: "left" | "center", destacado: boolean): React.CSSProperties {
  return {
    fontFamily: FONT_MONO,
    fontSize: 9.5,
    fontWeight: 600,
    letterSpacing: 0.3,
    textTransform: "uppercase",
    color: destacado ? T.muted : T.faint,
    textAlign: align,
    padding: "6px 8px",
    borderBottom: `1px solid ${T.line}`,
    whiteSpace: "nowrap",
    position: "sticky",
    top: 0,
    background: T.surface,
  };
}
function td(destacado: boolean): React.CSSProperties {
  return {
    padding: "4px 6px",
    borderBottom: `1px solid ${T.lineSoft}`,
    background: destacado ? undefined : T.bg,
    fontFamily: FONT_SANS,
    fontSize: 11.5,
    color: T.ink,
    whiteSpace: "nowrap",
  };
}
