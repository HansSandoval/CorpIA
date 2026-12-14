/**
 * Pantallas fuera de la app: login, olvidé mi contraseña, restablecer (desde
 * el enlace del correo) y el cambio obligatorio de la clave inicial.
 */
import { useState, type FormEvent, type ReactNode } from "react";
import { Eye, EyeOff } from "lucide-react";
import { FONT_DISPLAY, FONT_MONO, FONT_SANS, T } from "@/design/tokens";
import { useAuth } from "@/context/AuthProvider";
import { authApi, problemasPassword } from "@/api/auth";
import { ApiError } from "@/api/client";
import { LOGO_SRC } from "@/lib/logo";

/* ------------------------------------------------------------ piezas comunes */

/** Surcos de riego vistos desde arriba: curvas paralelas muy tenues sobre el azul de marca. */
const SURCOS = Array.from({ length: 22 }, (_, i) => {
  const y = -60 + i * 46;
  return `M-40 ${y} C 360 ${y - 120}, 760 ${y + 150}, 1240 ${y + 10} S 1800 ${y - 60}, 2000 ${y + 30}`;
});

function Marco({ titulo, sub, children }: { titulo: string; sub?: string; children: ReactNode }) {
  return (
    <div
      style={{
        position: "relative",
        minHeight: "100vh",
        boxSizing: "border-box",
        background: `radial-gradient(1200px 700px at 85% -10%, rgba(62,154,90,0.22), transparent 60%), linear-gradient(160deg, ${T.navy} 0%, ${T.navyDeep} 70%)`,
        display: "grid",
        placeItems: "center",
        padding: 24,
        fontFamily: FONT_SANS,
        overflow: "hidden",
      }}
    >
      <svg
        aria-hidden
        viewBox="0 0 1600 900"
        preserveAspectRatio="xMidYMid slice"
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", pointerEvents: "none" }}
      >
        {SURCOS.map((d, i) => (
          <path key={i} d={d} fill="none" stroke="#fff" strokeOpacity={i % 5 === 0 ? 0.09 : 0.045} strokeWidth={i % 5 === 0 ? 1.4 : 1} />
        ))}
      </svg>

      <div className="auth-tarjeta" style={{ position: "relative", width: "100%", maxWidth: 400 }}>
        <div
          style={{
            background: T.surface,
            borderRadius: 10,
            boxShadow: "0 24px 60px -18px rgba(8,16,40,0.55), 0 2px 6px rgba(8,16,40,0.18)",
            overflow: "hidden",
          }}
        >
          <div style={{ padding: "30px 30px 20px", borderBottom: `1px solid ${T.lineSoft}`, textAlign: "center" }}>
            <img src={LOGO_SRC} alt="Córpora Agrícola" width={210} height={79} style={{ display: "block", width: 210, height: "auto", margin: "0 auto" }} />
            <div style={{ fontFamily: FONT_DISPLAY, fontWeight: 800, fontSize: 15, color: T.navy, marginTop: 16 }}>CorpIA</div>
          </div>
          <div style={{ padding: "24px 30px 26px" }}>
            <h1 style={{ margin: 0, fontFamily: FONT_DISPLAY, fontSize: 19, fontWeight: 700, color: T.ink, letterSpacing: -0.2 }}>{titulo}</h1>
            {sub && <p style={{ margin: "6px 0 0", fontSize: 12.5, color: T.muted, lineHeight: 1.5 }}>{sub}</p>}
            <div style={{ marginTop: 20 }}>{children}</div>
          </div>
          <div style={{ height: 4, background: `linear-gradient(90deg, ${T.navy} 0 62%, ${T.brandGreen} 62% 100%)` }} />
        </div>
        <div style={{ marginTop: 18, textAlign: "center", fontFamily: FONT_DISPLAY, fontSize: 10, fontWeight: 600, letterSpacing: 1.6, color: "rgba(255,255,255,0.55)" }}>
          CÓRPORA AGRÍCOLA · CORPORA GLOBAL
        </div>
      </div>
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  width: "100%",
  boxSizing: "border-box",
  fontFamily: FONT_SANS,
  fontSize: 14,
  color: T.ink,
  background: T.surface,
  border: `1px solid ${T.line}`,
  borderRadius: 5,
  padding: "10px 12px",
  outline: "none",
  transition: "border-color 120ms ease, box-shadow 120ms ease",
};

export function Campo({
  etiqueta,
  children,
}: {
  etiqueta: string;
  children: ReactNode;
}) {
  return (
    <label style={{ display: "block", marginBottom: 14 }}>
      <span style={{ display: "block", fontFamily: FONT_MONO, fontSize: 10, letterSpacing: 0.5, color: T.muted, marginBottom: 5 }}>
        {etiqueta.toUpperCase()}
      </span>
      {children}
    </label>
  );
}

export function Entrada(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={["auth-input", props.className].filter(Boolean).join(" ")} style={{ ...inputStyle, ...props.style }} />;
}

function EntradaClave(props: React.InputHTMLAttributes<HTMLInputElement>) {
  const [ver, setVer] = useState(false);
  return (
    <div style={{ position: "relative" }}>
      <Entrada {...props} type={ver ? "text" : "password"} style={{ paddingRight: 38 }} />
      <button
        type="button"
        onClick={() => setVer((v) => !v)}
        aria-label={ver ? "Ocultar contraseña" : "Mostrar contraseña"}
        style={{ position: "absolute", right: 6, top: 6, border: "none", background: "none", cursor: "pointer", color: T.muted, padding: 4 }}
      >
        {ver ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  );
}

export function BotonPrimario({ children, disabled, type = "submit", onClick }: { children: ReactNode; disabled?: boolean; type?: "submit" | "button"; onClick?: () => void }) {
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className="btn-primario"
      style={{
        width: "100%",
        fontFamily: FONT_SANS,
        fontSize: 14,
        fontWeight: 600,
        letterSpacing: 0.1,
        color: "#fff",
        background: disabled ? T.faint : T.navy,
        border: "none",
        borderRadius: 5,
        padding: "11px 14px",
        cursor: disabled ? "default" : "pointer",
      }}
    >
      {children}
    </button>
  );
}

function Enlace({ children, onClick }: { children: ReactNode; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{ border: "none", background: "none", padding: 0, cursor: "pointer", color: T.navy, fontWeight: 500, fontSize: 12.5, fontFamily: FONT_SANS }}
    >
      {children}
    </button>
  );
}

export function Aviso({ tono, children }: { tono: "error" | "ok"; children: ReactNode }) {
  const c = tono === "error" ? { fg: T.alert, bg: T.alertSoft } : { fg: T.crop, bg: T.cropSoft };
  return (
    <div role={tono === "error" ? "alert" : "status"} style={{ background: c.bg, color: c.fg, fontSize: 12.5, padding: "8px 10px", borderRadius: 3, marginBottom: 14, lineHeight: 1.45 }}>
      {children}
    </div>
  );
}

const mensajeDe = (e: unknown) => (e instanceof ApiError ? e.message : "No se pudo conectar con el servidor. Reintenta.");

/** Requisitos de la clave nueva, marcados a medida que se cumplen. */
function Requisitos({ clave, email }: { clave: string; email?: string }) {
  const reglas: [string, boolean][] = [
    ["8 o más caracteres", clave.length >= 8],
    ["una mayúscula", /[A-Z]/.test(clave)],
    ["una minúscula", /[a-z]/.test(clave)],
    ["un número", /[0-9]/.test(clave)],
    ["distinta de Corpia123", clave.length > 0 && clave.toLowerCase() !== "corpia123"],
  ];
  const local = email?.split("@")[0]?.toLowerCase();
  if (local && local.length >= 4) reglas.push(["sin tu correo", clave.length > 0 && !clave.toLowerCase().includes(local)]);
  return (
    <ul style={{ listStyle: "none", padding: 0, margin: "-6px 0 14px", display: "grid", gridTemplateColumns: "1fr 1fr", gap: "3px 10px" }}>
      {reglas.map(([t, ok]) => (
        <li key={t} style={{ fontFamily: FONT_MONO, fontSize: 10.5, color: ok ? T.crop : T.faint }}>
          {ok ? "✓" : "·"} {t}
        </li>
      ))}
    </ul>
  );
}

/* ------------------------------------------------------------------- login */

export function Login() {
  const { entrar } = useAuth();
  const [modo, setModo] = useState<"login" | "olvide">("login");
  const [email, setEmail] = useState("");
  const [clave, setClave] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const onLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setEnviando(true);
    try {
      await entrar(email.trim(), clave);
    } catch (err) {
      setError(mensajeDe(err));
      setClave("");
    } finally {
      setEnviando(false);
    }
  };

  const onOlvide = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setEnviando(true);
    try {
      const r = await authApi.olvidePassword(email.trim());
      setOk(r.mensaje);
    } catch (err) {
      setError(mensajeDe(err));
    } finally {
      setEnviando(false);
    }
  };

  if (modo === "olvide") {
    return (
      <Marco titulo="Recuperar contraseña" sub="Te enviaremos un enlace a tu correo para crear una contraseña nueva. Vale 30 minutos.">
        <form onSubmit={onOlvide} noValidate>
          {error && <Aviso tono="error">{error}</Aviso>}
          {ok && <Aviso tono="ok">{ok}</Aviso>}
          <Campo etiqueta="Correo">
            <Entrada type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
          </Campo>
          <BotonPrimario disabled={enviando || !email}>{enviando ? "Enviando…" : "Enviar enlace"}</BotonPrimario>
          <div style={{ marginTop: 14, textAlign: "center" }}>
            <Enlace onClick={() => { setModo("login"); setOk(null); setError(null); }}>Volver a iniciar sesión</Enlace>
          </div>
        </form>
      </Marco>
    );
  }

  return (
    <Marco titulo="Iniciar sesión">
      <form onSubmit={onLogin} noValidate>
        {error && <Aviso tono="error">{error}</Aviso>}
        <Campo etiqueta="Correo">
          <Entrada type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
        </Campo>
        <Campo etiqueta="Contraseña">
          <EntradaClave autoComplete="current-password" value={clave} onChange={(e) => setClave(e.target.value)} required />
        </Campo>
        <BotonPrimario disabled={enviando || !email || !clave}>{enviando ? "Entrando…" : "Entrar"}</BotonPrimario>
        <div style={{ marginTop: 14, textAlign: "center" }}>
          <Enlace onClick={() => { setModo("olvide"); setError(null); }}>¿Olvidaste tu contraseña?</Enlace>
        </div>
      </form>
    </Marco>
  );
}

/** La sesión venció con la app abierta: el ingreso va encima y lo que se estaba editando sigue detrás. */
export function SesionVencida() {
  const { usuario, entrar, salir } = useAuth();
  const [clave, setClave] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const onEntrar = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setEnviando(true);
    try {
      await entrar(usuario!.email, clave);
    } catch (err) {
      setError(mensajeDe(err));
      setClave("");
      setEnviando(false);
    }
  };
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Tu sesión venció"
      tabIndex={-1}
      // Las teclas no llegan a la app de atrás (Escape cerraría una ventana abierta; Ctrl+Z desharía la planilla).
      onKeyDown={(e) => e.stopPropagation()}
      style={{ position: "fixed", inset: 0, zIndex: 2000, overflow: "auto", outline: "none" }}
    >
      <Marco titulo="Tu sesión venció" sub="Entra de nuevo para seguir donde estabas.">
        <form onSubmit={onEntrar} noValidate>
          {error && <Aviso tono="error">{error}</Aviso>}
          <Campo etiqueta="Correo">
            <Entrada type="email" autoComplete="username" value={usuario?.email ?? ""} readOnly tabIndex={-1} style={{ background: T.bg, color: T.muted }} />
          </Campo>
          <Campo etiqueta="Contraseña">
            <EntradaClave autoComplete="current-password" value={clave} onChange={(e) => setClave(e.target.value)} required autoFocus />
          </Campo>
          <BotonPrimario disabled={enviando || !clave}>{enviando ? "Entrando…" : "Entrar"}</BotonPrimario>
          <div style={{ marginTop: 14, textAlign: "center" }}>
            <Enlace onClick={() => window.confirm("Se pierde lo que no se alcanzó a guardar. ¿Entrar con otra cuenta?") && void salir().catch(() => undefined)}>
              Entrar con otra cuenta
            </Enlace>
          </div>
        </form>
      </Marco>
    </div>
  );
}

/* ------------------------------------------------ clave nueva (dos variantes) */

function FormClaveNueva({
  email,
  pedirActual,
  alGuardar,
  textoBoton,
}: {
  email?: string;
  pedirActual: boolean;
  alGuardar: (actual: string, nueva: string) => Promise<void>;
  textoBoton: string;
}) {
  const [actual, setActual] = useState("");
  const [nueva, setNueva] = useState("");
  const [repetir, setRepetir] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const problemas = problemasPassword(nueva, email);
  const valido = problemas.length === 0 && nueva === repetir && (!pedirActual || actual.length > 0);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valido) return;
    setError(null);
    setEnviando(true);
    try {
      await alGuardar(actual, nueva);
    } catch (err) {
      setError(mensajeDe(err));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <form onSubmit={onSubmit} noValidate>
      {error && <Aviso tono="error">{error}</Aviso>}
      {pedirActual && (
        <Campo etiqueta="Contraseña actual">
          <EntradaClave autoComplete="current-password" value={actual} onChange={(e) => setActual(e.target.value)} autoFocus />
        </Campo>
      )}
      <Campo etiqueta="Contraseña nueva">
        <EntradaClave autoComplete="new-password" value={nueva} onChange={(e) => setNueva(e.target.value)} autoFocus={!pedirActual} />
      </Campo>
      <Requisitos clave={nueva} email={email} />
      <Campo etiqueta="Repetir contraseña nueva">
        <EntradaClave autoComplete="new-password" value={repetir} onChange={(e) => setRepetir(e.target.value)} />
      </Campo>
      {repetir && nueva !== repetir && (
        <div style={{ margin: "-8px 0 12px", fontSize: 12, color: T.alert }}>Las contraseñas no coinciden.</div>
      )}
      <BotonPrimario disabled={!valido || enviando}>{enviando ? "Guardando…" : textoBoton}</BotonPrimario>
    </form>
  );
}

/** Obligatoria tras entrar con la clave inicial (o después de que el admin la restablezca). */
export function CambioObligatorio() {
  const { usuario, cambiarPassword, salir } = useAuth();
  return (
    <Marco
      titulo="Crea tu contraseña"
      sub={`Hola ${usuario?.nombre ?? ""}. Estás usando la contraseña inicial; antes de continuar debes elegir una propia.`}
    >
      <FormClaveNueva email={usuario?.email} pedirActual alGuardar={cambiarPassword} textoBoton="Guardar y continuar" />
      <div style={{ marginTop: 14, textAlign: "center" }}>
        <Enlace onClick={() => void salir()}>Cerrar sesión</Enlace>
      </div>
    </Marco>
  );
}

/** Desde el enlace del correo (`/?restablecer=<token>`). */
export function Restablecer({ token, alTerminar }: { token: string; alTerminar: () => void }) {
  const [listo, setListo] = useState<string | null>(null);
  return (
    <Marco titulo="Nueva contraseña" sub="Elige una contraseña nueva para tu cuenta.">
      {listo ? (
        <>
          <Aviso tono="ok">{listo}</Aviso>
          <BotonPrimario type="button" onClick={alTerminar}>Ir a iniciar sesión</BotonPrimario>
        </>
      ) : (
        <>
          <FormClaveNueva
            pedirActual={false}
            textoBoton="Guardar contraseña"
            alGuardar={async (_a, nueva) => {
              const r = await authApi.restablecerPassword(token, nueva);
              setListo(r.mensaje);
            }}
          />
          <div style={{ marginTop: 14, textAlign: "center" }}>
            <Enlace onClick={alTerminar}>Volver a iniciar sesión</Enlace>
          </div>
        </>
      )}
    </Marco>
  );
}

/** Cambio voluntario, desde el menú de la cuenta (modal). */
export function CambiarPasswordModal({ onCerrar }: { onCerrar: () => void }) {
  const { usuario, cambiarPassword } = useAuth();
  const [ok, setOk] = useState(false);
  return (
    <div
      onClick={onCerrar}
      style={{ position: "fixed", inset: 0, background: "rgba(21,33,63,0.35)", display: "grid", placeItems: "center", zIndex: 50, padding: 16 }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        style={{ background: T.surface, borderRadius: 4, border: `1px solid ${T.line}`, width: "100%", maxWidth: 380, boxSizing: "border-box", padding: 22, fontFamily: FONT_SANS, maxHeight: "90dvh", overflowY: "auto" }}
      >
        <h2 style={{ margin: "0 0 16px", fontFamily: FONT_DISPLAY, fontSize: 16, fontWeight: 600, color: T.ink }}>Cambiar contraseña</h2>
        {ok ? (
          <>
            <Aviso tono="ok">Contraseña actualizada. Tus otras sesiones se cerraron.</Aviso>
            <BotonPrimario type="button" onClick={onCerrar}>Cerrar</BotonPrimario>
          </>
        ) : (
          <FormClaveNueva
            email={usuario?.email}
            pedirActual
            textoBoton="Guardar"
            alGuardar={async (a, n) => {
              await cambiarPassword(a, n);
              setOk(true);
            }}
          />
        )}
      </div>
    </div>
  );
}

export function ServicioCaido({ alReintentar }: { alReintentar: () => void }) {
  return (
    <div role="alert" style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: T.bg, fontFamily: FONT_SANS, color: T.muted }}>
      <div style={{ textAlign: "center", display: "grid", gap: 12, justifyItems: "center" }}>
        El servicio no está disponible por un momento.
        <button type="button" onClick={alReintentar} style={{ fontFamily: FONT_SANS, fontSize: 13, padding: "8px 16px", border: `1px solid ${T.line}`, borderRadius: 4, background: "#fff", color: T.ink, cursor: "pointer" }}>
          Reintentar
        </button>
      </div>
    </div>
  );
}

export function Cargando() {
  return (
    <div style={{ minHeight: "100vh", display: "grid", placeItems: "center", background: T.bg, fontFamily: FONT_MONO, fontSize: 12, color: T.muted }}>
      Cargando…
    </div>
  );
}
