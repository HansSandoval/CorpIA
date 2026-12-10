import { useEffect, useState } from "react";
import { CalendarClock, CalendarRange, CloudSun, Gauge, KeyRound, LayoutGrid, LifeBuoy, LogOut, Menu, Sprout, Users, X, type LucideIcon } from "lucide-react";
import { FONT_DISPLAY, FONT_MONO, FONT_SANS, T, VELO } from "@/design/tokens";
import { useCampo } from "@/context/CampoProvider";
import { useAuth } from "@/context/AuthProvider";
import { useAyuda } from "@/context/ayuda";
import { ROL_ETIQUETA } from "@/api";
import { CambiarPasswordModal } from "@/modules/auth/PantallasAuth";
import { LOGO_SRC } from "@/lib/logo";
import { useEsMovil } from "@/lib/usePantalla";

export type ModuloId = "resumen" | "planificacion" | "riego" | "fertilizacion" | "turnos" | "clima" | "usuarios";

export const NAV: { id: ModuloId; label: string; icon: LucideIcon }[] = [
  { id: "resumen", label: "Resumen", icon: LayoutGrid },
  { id: "planificacion", label: "Planificación", icon: CalendarRange },
  { id: "riego", label: "Riego automatizado", icon: Gauge },
  { id: "fertilizacion", label: "Fertilización", icon: Sprout },
  { id: "turnos", label: "Turnos", icon: CalendarClock },
  { id: "clima", label: "Estación climática", icon: CloudSun },
];

export function Sidebar({ activo, onNavegar }: { activo: ModuloId; onNavegar: (id: ModuloId) => void }) {
  const { campos, campoId, setCampoId } = useCampo();
  const { usuario, salir } = useAuth();
  const [cambiarClave, setCambiarClave] = useState(false);
  const ayuda = useAyuda();
  const nav = usuario?.rol === "admin" ? [...NAV, { id: "usuarios" as const, label: "Usuarios", icon: Users }] : NAV;

  // En teléfono el menú es un cajón que se abre desde la barra superior.
  const esMovil = useEsMovil();
  const [abierto, setAbierto] = useState(false);
  const cajon = esMovil && abierto;
  useEffect(() => {
    if (!cajon) return;
    const alTeclear = (e: KeyboardEvent) => e.key === "Escape" && setAbierto(false);
    window.addEventListener("keydown", alTeclear);
    const previo = document.body.style.overflow;
    document.body.style.overflow = "hidden"; // la página de atrás no se desplaza
    return () => {
      window.removeEventListener("keydown", alTeclear);
      document.body.style.overflow = previo;
    };
  }, [cajon]);

  const contenido = (
    <>
      <div style={{ padding: "2px 10px 18px" }}>
        <img src={LOGO_SRC} alt="Córpora Agrícola" width={152} height={57} style={{ display: "block", width: 152, height: "auto" }} />
        <div style={{ display: "flex", alignItems: "center", gap: 7, marginTop: 12 }}>
          <span style={{ fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: 13.5, color: T.navy, letterSpacing: -0.1 }}>CorpIA</span>
          <span style={{ width: 1, height: 11, background: T.line }} />
          <span style={{ fontFamily: FONT_DISPLAY, fontSize: 10, fontWeight: 600, letterSpacing: 1.6, color: T.muted }}>RIEGO</span>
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

      <div data-ayuda="menu" style={{ display: "flex", flexDirection: "column", gap: 3 }}>
      {nav.map((n) => {
        const Icon = n.icon;
        const active = activo === n.id;
        return (
          <button
            key={n.id}
            onClick={() => {
              onNavegar(n.id);
              setAbierto(false);
            }}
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
              padding: esMovil ? "13px 12px" : "9px 11px",
              borderRadius: 4,
              fontFamily: FONT_SANS,
              fontSize: esMovil ? 15 : 13,
              fontWeight: active ? 600 : 450,
              textAlign: "left",
            }}
          >
            <Icon size={esMovil ? 18 : 15} color={active ? T.brandGreen : undefined} />
            {n.label}
          </button>
        );
      })}
      </div>

      <div style={{ marginTop: "auto", padding: "0 10px 10px" }}>
        <button
          onClick={() => {
            ayuda.alternar();
            setAbierto(false);
          }}
          aria-pressed={ayuda.activa}
          style={{
            width: "100%",
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontFamily: FONT_SANS,
            fontSize: esMovil ? 14 : 12.5,
            color: ayuda.activa ? T.crop : T.inkSoft,
            background: ayuda.activa ? T.cropSoft : "transparent",
            border: `1px solid ${ayuda.activa ? T.crop : T.line}`,
            borderRadius: 4,
            padding: esMovil ? "10px 11px" : "7px 10px",
            cursor: "pointer",
          }}
        >
          <LifeBuoy size={esMovil ? 16 : 14} />
          modo ayuda
          <span
            aria-hidden
            style={{
              marginLeft: "auto",
              width: 26,
              height: 14,
              borderRadius: 999,
              background: ayuda.activa ? T.crop : T.line,
              position: "relative",
              transition: "background 0.15s",
            }}
          >
            <span
              style={{
                position: "absolute",
                top: 2,
                left: ayuda.activa ? 14 : 2,
                width: 10,
                height: 10,
                borderRadius: "50%",
                background: "#fff",
                transition: "left 0.15s",
              }}
            />
          </span>
        </button>
      </div>

      <div style={{ borderTop: `1px solid ${T.lineSoft}`, padding: "12px 10px 0" }}>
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
          <button
            onClick={() => {
              setCambiarClave(true);
              setAbierto(false);
            }}
            style={esMovil ? botonCuentaMovil : botonCuenta}
            title="Cambiar contraseña"
          >
            <KeyRound size={13} /> clave
          </button>
          <button onClick={() => void salir()} style={esMovil ? botonCuentaMovil : botonCuenta} title="Cerrar sesión">
            <LogOut size={13} /> salir
          </button>
        </div>
      </div>
    </>
  );

  const modalClave = cambiarClave && <CambiarPasswordModal onCerrar={() => setCambiarClave(false)} />;

  if (esMovil) {
    return (
      <>
        <header
          style={{
            position: "sticky",
            top: 0,
            zIndex: 30,
            display: "flex",
            alignItems: "center",
            gap: 10,
            height: ALTO_BARRA_MOVIL,
            boxSizing: "border-box",
            padding: "0 12px 0 6px",
            background: T.surface,
            borderBottom: `1px solid ${T.line}`,
          }}
        >
          <button onClick={() => setAbierto(true)} aria-label="Abrir menú" aria-expanded={abierto} style={botonBarra}>
            <Menu size={22} />
          </button>
          <img src={LOGO_SRC} alt="Córpora Agrícola" width={88} height={33} style={{ display: "block", width: 88, height: "auto" }} />
          <div style={{ flex: 1 }} />
          <span style={{ fontFamily: FONT_SANS, fontSize: 13, fontWeight: 600, color: T.navy, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {nav.find((n) => n.id === activo)?.label}
          </span>
        </header>
        {abierto && (
          <>
            <div onClick={() => setAbierto(false)} style={{ position: "fixed", inset: 0, zIndex: 60, background: VELO }} />
            <aside
              className="cajon-menu"
              aria-label="Menú"
              style={{
                position: "fixed",
                top: 0,
                bottom: 0,
                left: 0,
                zIndex: 61,
                width: "min(300px, 86vw)",
                background: T.surface,
                boxShadow: "8px 0 30px rgba(21,33,63,0.22)",
                overflowY: "auto",
                boxSizing: "border-box",
                padding: "14px 10px 18px",
                display: "flex",
                flexDirection: "column",
                gap: 3,
              }}
            >
              <button
                onClick={() => setAbierto(false)}
                aria-label="Cerrar menú"
                style={{ ...botonBarra, position: "absolute", top: 8, right: 8 }}
              >
                <X size={22} />
              </button>
              {contenido}
            </aside>
          </>
        )}
        {modalClave}
      </>
    );
  }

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
      {contenido}
      {modalClave}
    </aside>
  );
}

/** Alto de la barra superior en teléfono (lo usan las vistas que se pegan debajo). */
export const ALTO_BARRA_MOVIL = 52;

const botonBarra: React.CSSProperties = {
  display: "grid",
  placeItems: "center",
  width: 44,
  height: 44,
  flexShrink: 0,
  border: "none",
  borderRadius: 6,
  background: "transparent",
  color: T.navy,
  cursor: "pointer",
};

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
const botonCuentaMovil: React.CSSProperties = { ...botonCuenta, fontSize: 13, padding: "11px 6px" };
