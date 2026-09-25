/**
 * Enviar el resumen ejecutivo por correo: destinatarios (hasta 10) y envío.
 * El correo lo arma el servidor con las mismas secciones que se ven en pantalla.
 */
import { useState, type KeyboardEvent } from "react";
import { Mail, X } from "lucide-react";
import { api, type ResumenEjecutivo } from "@/api";
import { ApiError } from "@/api/client";
import { FONT_DISPLAY, FONT_MONO, FONT_SANS, T, VELO } from "@/design/tokens";
import { fechaLarga } from "@/lib/semana";

const MAX = 10;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function EnviarResumenModal({
  resumen,
  sugeridos,
  onCerrar,
}: {
  resumen: ResumenEjecutivo;
  sugeridos: string[];
  onCerrar: () => void;
}) {
  const [lista, setLista] = useState<string[]>(sugeridos.filter(Boolean));
  const [texto, setTexto] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<{ tono: "ok" | "aviso" | "error"; msg: string } | null>(null);

  const agregar = (crudo: string) => {
    const nuevos = crudo
      .split(/[\s,;]+/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);
    const invalidos = nuevos.filter((e) => !EMAIL_RE.test(e));
    const validos = nuevos.filter((e) => EMAIL_RE.test(e) && !lista.includes(e));
    setLista((l) => [...l, ...validos].slice(0, MAX));
    setTexto(invalidos.join(" "));
    if (invalidos.length) setResultado({ tono: "error", msg: `Correo no válido: ${invalidos.join(", ")}` });
    else setResultado(null);
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (["Enter", ",", ";", " ", "Tab"].includes(e.key) && texto.trim()) {
      e.preventDefault();
      agregar(texto);
    } else if (e.key === "Backspace" && !texto && lista.length) {
      setLista((l) => l.slice(0, -1));
    }
  };

  const enviar = async () => {
    const pendientes = texto.trim();
    let destinatarios = lista;
    if (pendientes) {
      const extra = pendientes.split(/[\s,;]+/).map((s) => s.toLowerCase());
      if (extra.some((e) => !EMAIL_RE.test(e))) return agregar(pendientes);
      destinatarios = [...new Set([...lista, ...extra])].slice(0, MAX);
      setLista(destinatarios);
      setTexto("");
    }
    if (!destinatarios.length) return setResultado({ tono: "error", msg: "Agrega al menos un destinatario." });
    setEnviando(true);
    setResultado(null);
    try {
      const r = await api.enviarResumen(resumen.campo.id, { destinatarios, lunes: resumen.periodo.lunes });
      setResultado(
        r.smtpConfigurado
          ? r.enviados
            ? { tono: "ok", msg: `Resumen enviado a ${r.enviados} ${r.enviados === 1 ? "destinatario" : "destinatarios"}.` }
            : { tono: "error", msg: "El servidor de correo rechazó el envío. Revisa la configuración SMTP." }
          : { tono: "aviso", msg: "El servidor no tiene correo configurado (SMTP): el resumen no salió, quedó en el registro del servidor." },
      );
    } catch (e) {
      setResultado({ tono: "error", msg: e instanceof ApiError ? e.message : "No se pudo conectar con el servidor." });
    } finally {
      setEnviando(false);
    }
  };

  const colores = {
    ok: { fg: T.crop, bg: T.cropSoft },
    aviso: { fg: T.soil, bg: T.soilSoft },
    error: { fg: T.alert, bg: T.alertSoft },
  };

  return (
    <div onClick={onCerrar} style={{ position: "fixed", inset: 0, background: VELO, display: "grid", placeItems: "center", zIndex: 60, padding: 16 }}>
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Enviar resumen por correo"
        style={{ width: "100%", maxWidth: 480, background: T.surface, borderRadius: 10, boxShadow: "0 24px 60px -18px rgba(8,16,40,.5)", overflow: "hidden", fontFamily: FONT_SANS }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "16px 20px", borderBottom: `1px solid ${T.lineSoft}` }}>
          <div>
            <div style={{ fontFamily: FONT_DISPLAY, fontSize: 16, fontWeight: 700, color: T.ink }}>Enviar resumen por correo</div>
            <div style={{ fontFamily: FONT_MONO, fontSize: 10.5, color: T.muted, marginTop: 3 }}>
              {resumen.campo.nombre} · Semana {resumen.periodo.numero} · {fechaLarga(resumen.periodo.desde)} – {fechaLarga(resumen.periodo.hasta)}
            </div>
          </div>
          <button onClick={onCerrar} aria-label="Cerrar" style={{ border: "none", background: "none", cursor: "pointer", color: T.muted, padding: 4 }}>
            <X size={18} />
          </button>
        </div>

        <div style={{ padding: "18px 20px 20px" }}>
          <label style={{ display: "block", fontFamily: FONT_MONO, fontSize: 10, letterSpacing: 0.5, color: T.muted, marginBottom: 6 }}>
            DESTINATARIOS ({lista.length}/{MAX})
          </label>
          <div
            onClick={(e) => (e.currentTarget.querySelector("input") as HTMLInputElement | null)?.focus()}
            style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", minHeight: 42, border: `1px solid ${T.line}`, borderRadius: 6, padding: "6px 8px", cursor: "text" }}
          >
            {lista.map((e) => (
              <span key={e} style={{ display: "inline-flex", alignItems: "center", gap: 4, background: T.navySoft, color: T.navy, fontFamily: FONT_MONO, fontSize: 11.5, borderRadius: 999, padding: "3px 6px 3px 10px" }}>
                {e}
                <button
                  onClick={() => setLista((l) => l.filter((x) => x !== e))}
                  aria-label={`Quitar ${e}`}
                  style={{ border: "none", background: "none", cursor: "pointer", color: T.navy, padding: 0, display: "grid", placeItems: "center" }}
                >
                  <X size={12} />
                </button>
              </span>
            ))}
            {lista.length < MAX && (
              <input
                value={texto}
                onChange={(e) => setTexto(e.target.value)}
                onKeyDown={onKey}
                onBlur={() => texto.trim() && agregar(texto)}
                placeholder={lista.length ? "" : "correo@empresa.cl"}
                type="email"
                style={{ flex: 1, minWidth: 160, border: "none", outline: "none", fontFamily: FONT_SANS, fontSize: 13.5, color: T.ink, padding: "4px 2px" }}
              />
            )}
          </div>

          {resultado && (
            <div role="status" style={{ marginTop: 12, fontSize: 12.5, lineHeight: 1.45, color: colores[resultado.tono].fg, background: colores[resultado.tono].bg, borderRadius: 6, padding: "8px 11px" }}>
              {resultado.msg}
            </div>
          )}

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 18 }}>
            <button onClick={onCerrar} className="btn-ghost" style={{ fontFamily: FONT_SANS, fontSize: 13, color: T.inkSoft, background: T.surface, border: `1px solid ${T.line}`, borderRadius: 6, padding: "8px 14px", cursor: "pointer" }}>
              Cerrar
            </button>
            <button
              onClick={() => void enviar()}
              disabled={enviando}
              className="btn-primario"
              style={{ display: "inline-flex", alignItems: "center", gap: 7, fontFamily: FONT_SANS, fontSize: 13, fontWeight: 600, color: "#fff", background: enviando ? T.faint : T.navy, border: "none", borderRadius: 6, padding: "8px 16px", cursor: enviando ? "default" : "pointer" }}
            >
              <Mail size={14} /> {enviando ? "Enviando…" : "Enviar"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
