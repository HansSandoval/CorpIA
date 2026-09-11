import { CalendarRange, CloudSun, Gauge, LayoutGrid, type LucideIcon } from "lucide-react";
import { FONT_DISPLAY, FONT_MONO, FONT_SANS, T } from "@/design/tokens";
import { useCampo } from "@/context/CampoProvider";

export type ModuloId = "resumen" | "planificacion" | "riego" | "clima";

export const NAV: { id: ModuloId; label: string; icon: LucideIcon }[] = [
  { id: "resumen", label: "Resumen", icon: LayoutGrid },
  { id: "planificacion", label: "Planificación", icon: CalendarRange },
  { id: "riego", label: "Riego automatizado", icon: Gauge },
  { id: "clima", label: "Estación climática", icon: CloudSun },
];

export function Sidebar({ activo, onNavegar }: { activo: ModuloId; onNavegar: (id: ModuloId) => void }) {
  const { campos, campoId, setCampoId } = useCampo();

  return (
    <aside
      style={{
        width: 196,
        flexShrink: 0,
        background: T.surface,
        borderRight: `1px solid ${T.line}`,
        minHeight: "100vh",
        padding: "18px 10px",
        display: "flex",
        flexDirection: "column",
        gap: 3,
      }}
    >
      <div style={{ padding: "4px 10px 16px", display: "flex", alignItems: "center", gap: 8 }}>
        <div
          style={{
            width: 22,
            height: 22,
            borderRadius: 3,
            background: T.crop,
            display: "grid",
            placeItems: "center",
          }}
        >
          <span style={{ fontFamily: FONT_DISPLAY, fontSize: 12, fontWeight: 700, color: "#fff" }}>C</span>
        </div>
        <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 700, fontSize: 15, color: T.ink }}>CorpIA</span>
      </div>

      <div style={{ padding: "0 10px 14px" }}>
        <div style={{ fontFamily: FONT_MONO, fontSize: 9.5, letterSpacing: 0.6, color: T.faint, marginBottom: 5 }}>
          CAMPO
        </div>
        <select
          value={campoId}
          onChange={(e) => setCampoId(e.target.value)}
          style={{
            width: "100%",
            fontFamily: FONT_SANS,
            fontWeight: 600,
            fontSize: 13,
            color: T.ink,
            background: T.bg,
            border: `1px solid ${T.line}`,
            borderRadius: 3,
            padding: "7px 9px",
          }}
        >
          {campos.map((c) => (
            <option key={c.id} value={c.id}>
              {c.nombre}
            </option>
          ))}
        </select>
      </div>

      <div style={{ height: 1, background: T.lineSoft, margin: "0 10px 6px" }} />

      {NAV.map((n) => {
        const Icon = n.icon;
        const active = activo === n.id;
        return (
          <button
            key={n.id}
            onClick={() => onNavegar(n.id)}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 9,
              border: "none",
              cursor: "pointer",
              background: active ? T.cropSoft : "transparent",
              color: active ? T.crop : T.inkSoft,
              padding: "9px 11px",
              borderRadius: 3,
              fontFamily: FONT_SANS,
              fontSize: 13,
              fontWeight: active ? 600 : 450,
              textAlign: "left",
            }}
          >
            <Icon size={15} />
            {n.label}
          </button>
        );
      })}
    </aside>
  );
}
