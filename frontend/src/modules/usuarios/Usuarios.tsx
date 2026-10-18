/**
 * Administración de usuarios — solo rol admin (el backend también lo exige).
 * Crear (la persona recibe un enlace por correo para elegir su contraseña), editar
 * rol/campos, restablecer clave, desactivar/reactivar (baja lógica) y bitácora de auditoría.
 */
import { useMemo, useState, type FormEvent } from "react";
import { KeyRound, Pencil, Plus, Power, X } from "lucide-react";
import { FONT_DISPLAY, FONT_MONO, FONT_SANS, T } from "@/design/tokens";
import { GhostButton, Section } from "@/design/primitives";
import { useAsync } from "@/lib/useAsync";
import { useAuth } from "@/context/AuthProvider";
import { usuariosApi } from "@/api/auth";
import { ApiError } from "@/api/client";
import { ROL_DESCRIPCION, ROL_ETIQUETA, type RolUsuario, type UsuarioAdmin, type UsuarioConInvitacion } from "@/api";
import { Aviso, BotonPrimario, Campo, Entrada } from "../auth/PantallasAuth";

const ROLES: RolUsuario[] = ["admin", "general", "admin_campo", "auditor"];

const th: React.CSSProperties = {
  fontFamily: FONT_MONO,
  fontSize: 10,
  fontWeight: 500,
  letterSpacing: 0.4,
  color: T.muted,
  textAlign: "left",
  padding: "8px 12px",
  borderBottom: `1px solid ${T.lineSoft}`,
  whiteSpace: "nowrap",
};
const td: React.CSSProperties = {
  fontFamily: FONT_SANS,
  fontSize: 12.5,
  color: T.ink,
  padding: "9px 12px",
  borderBottom: `1px solid ${T.lineSoft}`,
  verticalAlign: "top",
};

const fechaHora = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("es-CL", { dateStyle: "short", timeStyle: "short" }) : "—";

const mensajeDe = (e: unknown) => (e instanceof ApiError ? e.message : "No se pudo conectar con el servidor.");

function Etiqueta({ texto, tono }: { texto: string; tono: "ok" | "alerta" | "neutro" | "agua" }) {
  const c = { ok: [T.crop, T.cropSoft], alerta: [T.alert, T.alertSoft], neutro: [T.muted, T.lineSoft], agua: [T.water, T.waterSoft] }[tono];
  return (
    <span style={{ display: "inline-block", fontFamily: FONT_MONO, fontSize: 10, color: c[0], background: c[1], padding: "2px 6px", borderRadius: 3, marginRight: 4, whiteSpace: "nowrap" }}>
      {texto}
    </span>
  );
}

export function Usuarios() {
  const { usuario: yo } = useAuth();
  const [recarga, setRecarga] = useState(0);
  const usuariosQ = useAsync(() => usuariosApi.listar(), [recarga]);
  const camposQ = useAsync(() => usuariosApi.campos(), []);
  const [pestana, setPestana] = useState<"usuarios" | "bitacora">("usuarios");
  const bitacoraQ = useAsync(() => (pestana === "bitacora" ? usuariosApi.auditoria(200) : Promise.resolve([])), [pestana, recarga]);
  const [editando, setEditando] = useState<UsuarioAdmin | "nuevo" | null>(null);
  const [aviso, setAviso] = useState<{ tono: "ok" | "error"; texto: string } | null>(null);
  const [filtro, setFiltro] = useState("");
  /** Enlace de invitación que NO pudo salir por correo: se muestra una vez para entregarlo a mano. */
  const [entrega, setEntrega] = useState<{ nombre: string; enlace: string; horas: number } | null>(null);
  const [probando, setProbando] = useState(false);

  /** Resultado de crear / restablecer: avisa si el correo salió o muestra el enlace. */
  const resultadoInvitacion = (r: UsuarioConInvitacion, texto: string) => {
    if (r.correoEnviado) {
      setEntrega(null);
      setAviso({ tono: "ok", texto: `${texto} Se le envió un correo con el enlace para elegir su contraseña.` });
    } else if (r.enlaceInvitacion) {
      setEntrega({ nombre: r.nombre, enlace: r.enlaceInvitacion, horas: r.horasEnlace });
      setAviso({ tono: "error", texto: `${texto} El correo no pudo salir: entrega el enlace a mano.` });
    }
    setRecarga((n) => n + 1);
  };

  const probarCorreo = async () => {
    setProbando(true);
    setAviso(null);
    try {
      const r = await usuariosApi.probarCorreo();
      setAviso(
        r.enviado
          ? { tono: "ok", texto: `Correo de prueba enviado a ${yo?.email ?? "tu correo"}.` }
          : { tono: "error", texto: r.smtpConfigurado ? "El servidor de correo rechazó el envío: revisa SMTP_USER, SMTP_PASS y SMTP_FROM." : "El envío de correos no está configurado (falta SMTP_HOST en el servidor)." },
      );
    } catch (e) {
      setAviso({ tono: "error", texto: mensajeDe(e) });
    } finally {
      setProbando(false);
    }
  };

  const nombreCampo = useMemo(() => new Map((camposQ.data ?? []).map((c) => [c.id, c.nombre])), [camposQ.data]);
  const lista = (usuariosQ.data ?? []).filter((u) =>
    `${u.nombre} ${u.email} ${ROL_ETIQUETA[u.rol]}`.toLowerCase().includes(filtro.trim().toLowerCase()),
  );

  const accion = async (fn: () => Promise<unknown>, ok: string) => {
    setAviso(null);
    try {
      await fn();
      setAviso({ tono: "ok", texto: ok });
      setRecarga((n) => n + 1);
    } catch (e) {
      setAviso({ tono: "error", texto: mensajeDe(e) });
    }
  };

  return (
    <main style={{ flex: 1, padding: "22px 28px 48px", maxWidth: 1240, minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 16, marginBottom: 18, flexWrap: "wrap" }}>
        <div>
          <h1 style={{ margin: 0, fontFamily: FONT_DISPLAY, fontSize: 22, fontWeight: 700, color: T.ink }}>Usuarios</h1>
          <div style={{ fontFamily: FONT_MONO, fontSize: 11, color: T.muted, marginTop: 4 }}>
            {(usuariosQ.data ?? []).filter((u) => u.activo).length} activos · {(usuariosQ.data ?? []).length} en total
          </div>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <button
            onClick={() => void probarCorreo()}
            disabled={probando}
            title="Envía un correo de prueba a tu propio correo"
            style={{ fontFamily: FONT_MONO, fontSize: 11, padding: "6px 12px", borderRadius: 3, cursor: "pointer", border: `1px solid ${T.line}`, background: T.surface, color: T.inkSoft, opacity: probando ? 0.6 : 1 }}
          >
            {probando ? "enviando…" : "probar correo"}
          </button>
          {(["usuarios", "bitacora"] as const).map((p) => (
            <button
              key={p}
              onClick={() => setPestana(p)}
              style={{
                fontFamily: FONT_MONO,
                fontSize: 11,
                padding: "6px 12px",
                borderRadius: 3,
                cursor: "pointer",
                border: `1px solid ${pestana === p ? T.crop : T.line}`,
                background: pestana === p ? T.cropSoft : T.surface,
                color: pestana === p ? T.crop : T.inkSoft,
              }}
            >
              {p === "usuarios" ? "usuarios" : "bitácora"}
            </button>
          ))}
        </div>
      </div>

      {aviso && <Aviso tono={aviso.tono}>{aviso.texto}</Aviso>}
      {entrega && <EnlaceEntrega entrega={entrega} onCerrar={() => setEntrega(null)} />}

      {pestana === "usuarios" ? (
        <Section
          flush
          title="Cuentas"
          right={
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <input
                placeholder="buscar…"
                value={filtro}
                onChange={(e) => setFiltro(e.target.value)}
                style={{ fontFamily: FONT_MONO, fontSize: 11, border: `1px solid ${T.line}`, borderRadius: 3, padding: "5px 9px", width: 160 }}
              />
              <button
                onClick={() => setEditando("nuevo")}
                style={{ display: "inline-flex", alignItems: "center", gap: 6, fontFamily: FONT_MONO, fontSize: 11, fontWeight: 600, color: "#fff", background: T.crop, border: "none", borderRadius: 3, padding: "6px 12px", cursor: "pointer" }}
              >
                <Plus size={13} /> nuevo usuario
              </button>
            </div>
          }
        >
          {usuariosQ.loading && !usuariosQ.data ? (
            <div style={{ padding: 16, color: T.muted, fontFamily: FONT_SANS }}>Cargando…</div>
          ) : usuariosQ.error ? (
            <div style={{ padding: 16 }}><Aviso tono="error">{mensajeDe(usuariosQ.error)}</Aviso></div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr>
                    <th style={th}>NOMBRE</th>
                    <th style={th}>ROL</th>
                    <th style={th}>CAMPOS QUE EDITA</th>
                    <th style={th}>ESTADO</th>
                    <th style={th}>ÚLTIMO ACCESO</th>
                    <th style={{ ...th, textAlign: "right" }}>ACCIONES</th>
                  </tr>
                </thead>
                <tbody>
                  {lista.map((u) => (
                    <tr key={u.id} style={{ opacity: u.activo ? 1 : 0.55 }}>
                      <td style={td}>
                        <div style={{ fontWeight: 600 }}>{u.nombre}{u.id === yo?.id && <span style={{ color: T.muted, fontWeight: 400 }}> (tú)</span>}</div>
                        <div style={{ fontFamily: FONT_MONO, fontSize: 11, color: T.muted }}>{u.email}</div>
                      </td>
                      <td style={td}>{ROL_ETIQUETA[u.rol]}</td>
                      <td style={{ ...td, fontSize: 12 }}>
                        {u.rol === "admin" || u.rol === "general"
                          ? "todos"
                          : u.rol === "auditor"
                            ? "ninguno (solo lectura)"
                            : u.camposAsignados.map((c) => nombreCampo.get(c) ?? c).join(", ")}
                      </td>
                      <td style={td}>
                        {u.activo ? <Etiqueta texto="activo" tono="ok" /> : <Etiqueta texto="desactivado" tono="neutro" />}
                        {u.bloqueado && <Etiqueta texto="bloqueado" tono="alerta" />}
                        {u.debeCambiarPassword && u.activo && <Etiqueta texto="sin elegir contraseña" tono="agua" />}
                      </td>
                      <td style={{ ...td, fontFamily: FONT_MONO, fontSize: 11, color: T.inkSoft }}>{fechaHora(u.ultimoAcceso)}</td>
                      <td style={{ ...td, textAlign: "right", whiteSpace: "nowrap" }}>
                        <span style={{ display: "inline-flex", gap: 6 }}>
                          <GhostButton onClick={() => setEditando(u)}><Pencil size={12} /></GhostButton>
                          <GhostButton
                            onClick={() =>
                              window.confirm(`¿Restablecer el acceso de ${u.nombre}? Su contraseña actual deja de servir, sus sesiones se cerrarán y recibirá un enlace para elegir una nueva.`) &&
                              void usuariosApi
                                .restablecerPassword(u.id)
                                .then((r) => resultadoInvitacion(r, `Acceso de ${u.nombre} restablecido.`))
                                .catch((e) => setAviso({ tono: "error", texto: mensajeDe(e) }))
                            }
                          >
                            <KeyRound size={12} />
                          </GhostButton>
                          {u.id !== yo?.id && (
                            <GhostButton
                              onClick={() =>
                                u.activo
                                  ? window.confirm(`¿Desactivar a ${u.nombre}? No podrá entrar; su historial se conserva.`) &&
                                    void accion(() => usuariosApi.desactivar(u.id), `${u.nombre} desactivado.`)
                                  : void accion(() => usuariosApi.editar(u.id, { activo: true }), `${u.nombre} reactivado.`)
                              }
                            >
                              <Power size={12} color={u.activo ? T.alert : T.crop} />
                            </GhostButton>
                          )}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>
      ) : (
        <Section flush title="Bitácora (últimos 200 eventos)">
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th style={th}>FECHA</th>
                  <th style={th}>USUARIO</th>
                  <th style={th}>ACCIÓN</th>
                  <th style={th}>CAMPO</th>
                  <th style={th}>IP</th>
                </tr>
              </thead>
              <tbody>
                {(bitacoraQ.data ?? []).map((e) => (
                  <tr key={e.id}>
                    <td style={{ ...td, fontFamily: FONT_MONO, fontSize: 11 }}>{fechaHora(e.fecha)}</td>
                    <td style={{ ...td, fontSize: 12 }}>{e.usuario ?? "—"}</td>
                    <td style={{ ...td, fontFamily: FONT_MONO, fontSize: 11 }}>{e.accion}</td>
                    <td style={{ ...td, fontSize: 12 }}>{e.campo ? nombreCampo.get(e.campo) ?? e.campo : "—"}</td>
                    <td style={{ ...td, fontFamily: FONT_MONO, fontSize: 11, color: T.muted }}>{e.ip ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      {editando && (
        <FormUsuario
          inicial={editando === "nuevo" ? null : editando}
          campos={camposQ.data ?? []}
          esYo={editando !== "nuevo" && editando.id === yo?.id}
          onCerrar={() => setEditando(null)}
          onGuardado={(texto) => {
            setEditando(null);
            setAviso({ tono: "ok", texto });
            setRecarga((n) => n + 1);
          }}
          onInvitado={(r) => {
            setEditando(null);
            resultadoInvitacion(r, `Usuario ${r.email} creado.`);
          }}
        />
      )}
    </main>
  );
}

function FormUsuario({
  inicial,
  campos,
  esYo,
  onCerrar,
  onGuardado,
  onInvitado,
}: {
  inicial: UsuarioAdmin | null;
  campos: { id: string; nombre: string }[];
  esYo: boolean;
  onCerrar: () => void;
  onGuardado: (mensaje: string) => void;
  onInvitado: (r: UsuarioConInvitacion) => void;
}) {
  const [nombre, setNombre] = useState(inicial?.nombre ?? "");
  const [email, setEmail] = useState(inicial?.email ?? "");
  const [rol, setRol] = useState<RolUsuario>(inicial?.rol ?? "auditor");
  const [asignados, setAsignados] = useState<string[]>(inicial?.camposAsignados ?? []);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const valido =
    nombre.trim().length >= 2 && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim()) && (rol !== "admin_campo" || asignados.length > 0);

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!valido) return;
    setEnviando(true);
    setError(null);
    const datos = { nombre: nombre.trim(), email: email.trim(), rol, camposAsignados: rol === "admin_campo" ? asignados : [] };
    try {
      if (inicial) {
        await usuariosApi.editar(inicial.id, datos);
        onGuardado(`Cambios de ${datos.nombre} guardados.`);
      } else {
        onInvitado(await usuariosApi.crear(datos));
      }
    } catch (err) {
      setError(mensajeDe(err));
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div
      onClick={onCerrar}
      style={{ position: "fixed", inset: 0, background: "rgba(21,33,63,0.35)", display: "grid", placeItems: "center", zIndex: 50, padding: 16 }}
    >
      <form
        onSubmit={onSubmit}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        noValidate
        style={{ background: T.surface, borderRadius: 4, border: `1px solid ${T.line}`, width: "100%", maxWidth: 460, boxSizing: "border-box", padding: 22, fontFamily: FONT_SANS, maxHeight: "90vh", overflowY: "auto" }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
          <h2 style={{ margin: 0, fontFamily: FONT_DISPLAY, fontSize: 16, fontWeight: 600, color: T.ink }}>
            {inicial ? "Editar usuario" : "Nuevo usuario"}
          </h2>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" style={{ border: "none", background: "none", cursor: "pointer", color: T.muted }}>
            <X size={18} />
          </button>
        </div>
        {error && <Aviso tono="error">{error}</Aviso>}
        <Campo etiqueta="Nombre y apellido">
          <Entrada value={nombre} onChange={(e) => setNombre(e.target.value)} maxLength={120} autoFocus />
        </Campo>
        <Campo etiqueta="Correo">
          <Entrada type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} />
        </Campo>
        <div style={{ marginBottom: 14 }}>
          <div style={{ fontFamily: FONT_MONO, fontSize: 10, letterSpacing: 0.5, color: T.muted, marginBottom: 6 }}>ROL</div>
          {ROLES.map((r) => (
            <label
              key={r}
              style={{
                display: "flex",
                gap: 9,
                alignItems: "flex-start",
                padding: "7px 9px",
                border: `1px solid ${rol === r ? T.crop : T.lineSoft}`,
                background: rol === r ? T.cropSoft : "transparent",
                borderRadius: 3,
                marginBottom: 5,
                cursor: esYo ? "default" : "pointer",
                opacity: esYo && rol !== r ? 0.5 : 1,
              }}
            >
              <input type="radio" name="rol" checked={rol === r} disabled={esYo} onChange={() => setRol(r)} style={{ marginTop: 2 }} />
              <span>
                <span style={{ fontSize: 13, fontWeight: 600, color: T.ink }}>{ROL_ETIQUETA[r]}</span>
                <span style={{ display: "block", fontSize: 11.5, color: T.muted }}>{ROL_DESCRIPCION[r]}</span>
              </span>
            </label>
          ))}
        </div>
        {rol === "admin_campo" && (
          <div style={{ marginBottom: 14 }}>
            <div style={{ fontFamily: FONT_MONO, fontSize: 10, letterSpacing: 0.5, color: T.muted, marginBottom: 6 }}>CAMPOS QUE PUEDE EDITAR</div>
            {campos.map((c) => (
              <label key={c.id} style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, marginBottom: 4, cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={asignados.includes(c.id)}
                  onChange={(e) => setAsignados((a) => (e.target.checked ? [...a, c.id] : a.filter((x) => x !== c.id)))}
                />
                {c.nombre}
              </label>
            ))}
            {asignados.length === 0 && <div style={{ fontSize: 11.5, color: T.alert }}>Elige al menos un campo.</div>}
          </div>
        )}
        {!inicial && (
          <div style={{ fontSize: 12, color: T.inkSoft, background: T.bg, padding: "8px 10px", borderRadius: 3, marginBottom: 14 }}>
            Recibirá un correo con un enlace para elegir su contraseña.
          </div>
        )}
        <BotonPrimario disabled={!valido || enviando}>{enviando ? "Guardando…" : inicial ? "Guardar cambios" : "Crear usuario"}</BotonPrimario>
      </form>
    </div>
  );
}

/** Enlace de invitación para entregar a mano cuando el correo no pudo salir. Se muestra una sola vez. */
function EnlaceEntrega({ entrega, onCerrar }: { entrega: { nombre: string; enlace: string; horas: number }; onCerrar: () => void }) {
  const [copiado, setCopiado] = useState(false);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(entrega.enlace);
      setCopiado(true);
    } catch {
      /* sin portapapeles: el enlace queda seleccionable en pantalla */
    }
  };
  return (
    <div style={{ background: T.surface, border: `1px solid ${T.line}`, borderRadius: 6, padding: "12px 14px", margin: "0 0 14px" }}>
      <div style={{ fontFamily: FONT_SANS, fontSize: 13, color: T.ink, marginBottom: 8 }}>
        Enlace para <b>{entrega.nombre}</b> (un solo uso, vale {entrega.horas} horas):
      </div>
      <input
        readOnly
        value={entrega.enlace}
        onFocus={(e) => e.currentTarget.select()}
        aria-label="Enlace de invitación"
        style={{ width: "100%", boxSizing: "border-box", fontFamily: FONT_MONO, fontSize: 12, border: `1px solid ${T.line}`, borderRadius: 3, padding: "7px 9px", color: T.ink }}
      />
      <div style={{ display: "flex", gap: 8, marginTop: 8 }}>
        <GhostButton onClick={() => void copiar()}>{copiado ? "copiado" : "copiar enlace"}</GhostButton>
        <GhostButton onClick={onCerrar}>cerrar</GhostButton>
      </div>
    </div>
  );
}
