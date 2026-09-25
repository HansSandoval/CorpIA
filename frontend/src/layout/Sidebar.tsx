import { useState } from "react";
import { CalendarRange, CloudSun, Gauge, KeyRound, LayoutGrid, LogOut, Users, type LucideIcon } from "lucide-react";
import { FONT_DISPLAY, FONT_MONO, FONT_SANS, T } from "@/design/tokens";
import { useCampo } from "@/context/CampoProvider";
import { useAuth } from "@/context/AuthProvider";
import { ROL_ETIQUETA } from "@/api";
import { CambiarPasswordModal } from "@/modules/auth/PantallasAuth";
import { LOGO_SRC_SVG } from "@/lib/logo";

export type ModuloId = "resumen" | "planificacion" | "riego" | "clima" | "usuarios";

export const NAV: { id: ModuloId; label: string; icon: LucideIcon }[] = [
  { id: "resumen", label: "Resumen", icon: LayoutGrid },
  { id: "planificacion", label: "Planificación", icon: CalendarRange },
  { id: "riego", label: "Riego automatizado", icon: Gauge },
  { id: "clima", label: "Estación climática", icon: CloudSun },
];

export function Sidebar({ activo, onNavegar }: { activo: ModuloId; onNavegar: (id: ModuloId) => void }) {
  const { campos, campoId, setCampoId } = useCampo();
  const { usuario, salir } = useAuth();
  const [cambiarClave, setCambiarClave] = useState(false);
  const nav = usuario?.rol === "admin" ? [...NAV, { id: "usuarios" as const, label: "Usuarios", icon: Users }] : NAV;

  return (
    <aside
      style={{
        width: 196,
        flexShrink: 0,
        background: T.surface,
        borderRight: `1px solid ${T.line}`,
        height: "100vh",
        position: "sticky",
        top: 0,
        overflowY: "auto",
        boxSizing: "border-box",
        padding: "18px 10px",
        display: "flex",
        flexDirection: "column",
        gap: 3,
      }}
    >
      <div style={{ padding: "2px 10px 18px" }}>
        <img src={LOGO_SRC_SVG} alt="Córpora Agrícola" width={152} height={58} style={{ display: "block", width: 152, height: "auto" }} />
        <div style={{ display: "flex", alignItems: "center", gap: 7, marginTop: 12 }}>
          <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: 13.5, color: T.navy, letterSpacing: -0.1 }}>CorpIA</span>
          <span style={{ width: 1, height: 11, background: T.line }} />
          <span style={{ fontFamily: FONT_MONO, fontSize: 9.5, letterSpacing: 0.5, color: T.muted }}>RIEGO</span>
        </div>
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

      {nav.map((n) => {
        const Icon = n.icon;
        const active = activo === n.id;
        return (
          <button
            key={n.id}
            onClick={() => onNavegar(n.id)}
            className="nav-item"
            aria-current={active ? "page" : undefined}
            style={{
              display: "flex",
              alignItems: "center",
              gap: 9,
              border: "none",
              cursor: "pointer",
              background: active ? T.navySoft : "transparent",
              color: active ? T.navy : T.inkSoft,
              boxShadow: active ? `inset 3px 0 0 ${T.brandGreen}` : "none",
              padding: "9px 11px",
              borderRadius: 4,
              fontFamily: FONT_SANS,
              fontSize: 13,
              fontWeight: active ? 600 : 450,
              textAlign: "left",
            }}
          >
            <Icon size={15} color={active ? T.brandGreen : undefined} />
            {n.label}
          </button>
        );
      })}

      <div style={{ marginTop: "auto", borderTop: `1px solid ${T.lineSoft}`, padding: "12px 10px 0" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 9 }}>
          <div
            aria-hidden
            style={{
              width: 28,
              height: 28,
              flexShrink: 0,
              borderRadius: "50%",
              background: T.navy,
              color: "#fff",
              display: "grid",
              placeItems: "center",
              fontFamily: FONT_DISPLAY,
              fontSize: 11,
              fontWeight: 700,
            }}
          >
            {iniciales(usuario?.nombre)}
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontFamily: FONT_SANS, fontSize: 12.5, fontWeight: 600, color: T.ink, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }} title={usuario?.email}>
              {usuario?.nombre}
            </div>
            <div style={{ fontFamily: FONT_MONO, fontSize: 10, color: T.muted, marginTop: 1 }}>
              {usuario ? ROL_ETIQUETA[usuario.rol].toUpperCase() : ""}
            </div>
          </div>
        </div>
        <div style={{ display: "flex", gap: 4, marginTop: 8 }}>
          <button onClick={() => setCambiarClave(true)} style={botonCuenta} title="Cambiar contraseña">
            <KeyRound size={13} /> clave
          </button>
          <button onClick={() => void salir()} style={botonCuenta} title="Cerrar sesión">
            <LogOut size={13} /> salir
          </button>
        </div>
      </div>
      {cambiarClave && <CambiarPasswordModal onCerrar={() => setCambiarClave(false)} />}
    </aside>
  );
}

function iniciales(nombre?: string): string {
  const partes = (nombre ?? "").trim().split(/\s+/).filter(Boolean);
  return ((partes[0]?.[0] ?? "") + (partes.length > 1 ? partes[partes.length - 1][0] : "")).toUpperCase() || "·";
}

const botonCuenta: React.CSSProperties = {
  flex: 1,
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 5,
  fontFamily: FONT_MONO,
  fontSize: 10.5,
  color: T.inkSoft,
  background: T.surface,
  border: `1px solid ${T.line}`,
  borderRadius: 3,
  padding: "5px 6px",
  cursor: "pointer",
};
