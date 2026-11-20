/**
 * Recorrido del modo ayuda: un paso a la vez, ilumina el elemento del que habla
 * (el resto de la pantalla se oscurece) y lo explica en una tarjeta junto a él.
 * Se avanza con los botones o con ← → y se cierra con Esc. Lo iluminado se
 * puede seguir usando: el velo no bloquea clics.
 *
 * Cada sección se recorre sola la primera vez que se abre con el modo ayuda
 * activo; después queda un botón «ayuda de esta sección» para repetirla.
 *
 * El elemento se busca por `data-ayuda`, por selector o por el texto que
 * muestra; si no está en pantalla (p. ej. una lista vacía) la tarjeta va al
 * centro. `abrir` hace clic en algo antes (una pestaña) para llegar a él.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, LifeBuoy, X } from "lucide-react";
import { FONT_DISPLAY, FONT_MONO, FONT_SANS, T } from "@/design/tokens";
import { useAyuda } from "@/context/ayuda";
import { useEsMovil } from "@/lib/usePantalla";
import type { PasoAyuda } from "@/lib/ayuda";

const ANCHO_TARJETA = 360;
const MARGEN = 8; // aire alrededor de lo iluminado
const CLAVE_VISTAS = "corpia.ayuda.vistas";

/** Un contenedor sin caja propia (p. ej. `display: contents`) no se puede iluminar: se usa su primer hijo visible. */
function conCaja(el: HTMLElement | null): HTMLElement | null {
  let actual = el;
  while (actual && actual.getBoundingClientRect().width === 0 && actual.firstElementChild instanceof HTMLElement) {
    actual = actual.firstElementChild;
  }
  return actual && actual.getBoundingClientRect().width > 0 ? actual : null;
}

function buscar(p: PasoAyuda): HTMLElement | null {
  if (p.ancla) {
    const el = conCaja(document.querySelector<HTMLElement>(`[data-ayuda="${p.ancla}"]`));
    if (el) return el;
  }
  if (p.selector) {
    const el = conCaja(document.querySelector<HTMLElement>(p.selector));
    if (el) return el;
  }
  if (p.texto) {
    const objetivo = p.texto.toLowerCase();
    // Primero los títulos de la sección, después sus controles y recién al final el menú.
    for (const grupo of ["main h1, main h2", "main button, main th, main select", "aside button, header button"]) {
      for (const el of document.querySelectorAll<HTMLElement>(grupo)) {
        const t = (el.textContent ?? "").replace(/\s+/g, " ").trim().toLowerCase();
        if (t.startsWith(objetivo) && el.offsetParent !== null) return el;
      }
    }
  }
  return null;
}

function leerVistas(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(CLAVE_VISTAS) ?? "[]") as string[]);
  } catch {
    return new Set();
  }
}
function marcarVista(seccion: string) {
  try {
    const v = leerVistas();
    v.add(seccion);
    localStorage.setItem(CLAVE_VISTAS, JSON.stringify([...v]));
  } catch {
    /* sin almacenamiento */
  }
}

type Rect = { top: number; left: number; width: number; height: number };

export function Recorrido({ seccion, pasos }: { seccion: string; pasos: PasoAyuda[] }) {
  const { activa } = useAyuda();
  const esMovil = useEsMovil();
  const [abierto, setAbierto] = useState(false);
  const [i, setI] = useState(0);
  const [rect, setRect] = useState<Rect | null>(null);
  const objetivo = useRef<HTMLElement | null>(null);
  const tarjeta = useRef<HTMLDivElement | null>(null);
  const [altoTarjeta, setAltoTarjeta] = useState(200);

  // Primera visita a la sección con el modo ayuda activo: arranca solo.
  useEffect(() => {
    if (!activa || pasos.length === 0) {
      setAbierto(false);
      return;
    }
    if (!leerVistas().has(seccion)) {
      setI(0);
      setAbierto(true);
    }
  }, [activa, seccion, pasos.length]);

  const cerrar = useCallback(() => {
    setAbierto(false);
    marcarVista(seccion);
  }, [seccion]);

  const paso = pasos[Math.min(i, pasos.length - 1)];
  const ultimo = i >= pasos.length - 1;
  const siguiente = useCallback(() => (ultimo ? cerrar() : setI((n) => n + 1)), [ultimo, cerrar]);
  const anterior = useCallback(() => setI((n) => Math.max(0, n - 1)), []);

  // Mide dónde está lo iluminado. Se llama al encontrarlo, al desplazar la página (también
  // las tablas con su propio desplazamiento) y al cambiar el tamaño; un respaldo cada 150 ms
  // cubre el desplazamiento suave y lo que cambia de lugar sin evento.
  const medir = useCallback(() => {
    const el = objetivo.current;
    if (!el || !el.isConnected) {
      setRect((prev) => (prev ? null : prev));
      return;
    }
    const caja = el.getBoundingClientRect();
    // Solo la parte visible: una tabla larga no se ilumina fuera de la pantalla.
    const top = Math.max(caja.top, MARGEN);
    const left = Math.max(caja.left, MARGEN);
    const bottom = Math.min(caja.bottom, window.innerHeight - MARGEN);
    const right = Math.min(caja.right, window.innerWidth - MARGEN);
    if (bottom - top < 4 || right - left < 4) {
      setRect((prev) => (prev ? null : prev));
      return;
    }
    const r = { top, left, width: right - left, height: bottom - top };
    setRect((prev) =>
      prev && Math.abs(prev.top - r.top) < 0.5 && Math.abs(prev.left - r.left) < 0.5 && prev.width === r.width && prev.height === r.height
        ? prev
        : { top: r.top, left: r.left, width: r.width, height: r.height },
    );
  }, []);

  // Busca el elemento del paso (abriendo antes la pestaña si hace falta) y lo trae a la vista.
  useEffect(() => {
    if (!abierto || !paso) return;
    objetivo.current = null;
    setRect(null);
    if (paso.abrir) document.querySelector<HTMLElement>(`[data-ayuda="${paso.abrir}"]`)?.click();
    let respaldo = 0;
    const t = window.setTimeout(() => {
      const el = buscar(paso);
      objetivo.current = el;
      if (el) {
        // Lo que es más alto que la pantalla se lleva arriba; lo demás, al centro.
        const alto = el.getBoundingClientRect().height > window.innerHeight * 0.7;
        el.scrollIntoView({ block: alto ? "start" : "center", behavior: "smooth" });
        // Si el desplazamiento suave no alcanzó a llegar, se salta directo.
        respaldo = window.setTimeout(() => {
          const r = el.getBoundingClientRect();
          if (r.bottom < 0 || r.top > window.innerHeight) el.scrollIntoView({ block: alto ? "start" : "center" });
          medir();
        }, 700);
      }
      medir();
    }, paso.abrir ? 250 : 40);
    return () => {
      window.clearTimeout(t);
      window.clearTimeout(respaldo);
    };
  }, [abierto, paso, medir]);

  useEffect(() => {
    if (!abierto) return;
    window.addEventListener("scroll", medir, true);
    window.addEventListener("resize", medir);
    const intervalo = window.setInterval(medir, 150);
    return () => {
      window.removeEventListener("scroll", medir, true);
      window.removeEventListener("resize", medir);
      window.clearInterval(intervalo);
    };
  }, [abierto, medir]);

  useLayoutEffect(() => {
    if (tarjeta.current) setAltoTarjeta(tarjeta.current.offsetHeight);
  }, [abierto, i, rect == null]);

  useEffect(() => {
    if (!abierto) return;
    const tecla = (e: KeyboardEvent) => {
      const escribiendo = (e.target as HTMLElement | null)?.closest?.("input, textarea, select");
      if (e.key === "Escape") cerrar();
      else if (!escribiendo && e.key === "ArrowRight") siguiente();
      else if (!escribiendo && e.key === "ArrowLeft") anterior();
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [abierto, cerrar, siguiente, anterior]);

  if (!activa || pasos.length === 0) return null;

  if (!abierto) {
    return (
      <button
        onClick={() => {
          setI(0);
          setAbierto(true);
        }}
        style={{
          position: "fixed",
          zIndex: 90,
          right: esMovil ? 10 : 22,
          bottom: esMovil ? 10 : 22,
          display: "flex",
          alignItems: "center",
          gap: 7,
          fontFamily: FONT_SANS,
          fontSize: 12.5,
          fontWeight: 600,
          color: "#fff",
          background: T.crop,
          border: "none",
          borderRadius: 999,
          padding: "9px 14px",
          boxShadow: "0 8px 24px rgba(21,33,63,0.28)",
          cursor: "pointer",
        }}
      >
        <LifeBuoy size={15} /> ayuda de esta sección
      </button>
    );
  }

  // Dónde va la tarjeta: debajo de lo iluminado si cabe; si no, encima; en el teléfono, abajo.
  const vw = document.documentElement.clientWidth; // sin la barra de desplazamiento
  const vh = document.documentElement.clientHeight;
  let posicion: React.CSSProperties;
  if (esMovil) {
    const arriba = rect != null && rect.top + rect.height / 2 > vh / 2;
    posicion = arriba ? { left: 8, right: 8, top: 8 } : { left: 8, right: 8, bottom: 8 };
  } else if (rect) {
    const left = Math.min(Math.max(12, rect.left), vw - ANCHO_TARJETA - 12);
    const abajo = rect.top + rect.height + MARGEN + 12;
    const arriba = rect.top - MARGEN - 12 - altoTarjeta;
    if (abajo + altoTarjeta < vh - 12) posicion = { left, top: abajo, width: ANCHO_TARJETA };
    else if (arriba >= 12) posicion = { left, top: arriba, width: ANCHO_TARJETA };
    // Lo iluminado ocupa casi toda la pantalla: la tarjeta va en la esquina inferior derecha.
    else posicion = { left: vw - ANCHO_TARJETA - 22, top: vh - altoTarjeta - 22, width: ANCHO_TARJETA };
  } else {
    posicion = { left: (vw - ANCHO_TARJETA) / 2, top: Math.max(12, (vh - altoTarjeta) / 2), width: ANCHO_TARJETA };
  }

  const boton = (primario: boolean): React.CSSProperties => ({
    display: "inline-flex",
    alignItems: "center",
    gap: 4,
    fontFamily: FONT_MONO,
    fontSize: 11.5,
    fontWeight: 600,
    borderRadius: 3,
    padding: esMovil ? "9px 14px" : "7px 12px",
    cursor: "pointer",
    border: primario ? "none" : `1px solid ${T.line}`,
    background: primario ? T.crop : T.surface,
    color: primario ? "#fff" : T.inkSoft,
  });

  return (
    <>
      {/* Velo con un hueco sobre lo explicado; no bloquea clics. */}
      <div
        aria-hidden
        style={
          rect
            ? {
                position: "fixed",
                zIndex: 89,
                top: rect.top - MARGEN,
                left: rect.left - MARGEN,
                width: rect.width + MARGEN * 2,
                height: rect.height + MARGEN * 2,
                borderRadius: 6,
                boxShadow: `0 0 0 3px ${T.crop}, 0 0 0 9999px rgba(21,33,63,0.42)`,
                pointerEvents: "none",
                transition: "top 0.18s, left 0.18s, width 0.18s, height 0.18s",
              }
            : { position: "fixed", zIndex: 89, inset: 0, background: "rgba(21,33,63,0.42)", pointerEvents: "none" }
        }
      />
      <div
        ref={tarjeta}
        role="dialog"
        aria-label={`Ayuda: ${paso.titulo}`}
        style={{
          position: "fixed",
          zIndex: 90,
          boxSizing: "border-box",
          ...posicion,
          background: T.surface,
          border: `1px solid ${T.crop}`,
          borderRadius: 8,
          boxShadow: "0 16px 44px rgba(21,33,63,0.3)",
          padding: "14px 16px 12px",
          transition: "top 0.18s, left 0.18s",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
          <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }} aria-label={`Paso ${i + 1} de ${pasos.length}`}>
            {pasos.map((_, n) => (
              <button
                key={n}
                onClick={() => setI(n)}
                aria-label={`Ir al paso ${n + 1}`}
                style={{
                  width: n === i ? 18 : 7,
                  height: 7,
                  padding: 0,
                  border: "none",
                  borderRadius: 999,
                  background: n === i ? T.crop : n < i ? T.cropSoft : T.line,
                  cursor: "pointer",
                  transition: "width 0.15s",
                }}
              />
            ))}
          </div>
          <button onClick={cerrar} aria-label="Cerrar ayuda" title="Cerrar (Esc)" style={{ border: "none", background: "none", cursor: "pointer", color: T.muted, padding: 2 }}>
            <X size={15} />
          </button>
        </div>
        <div style={{ fontFamily: FONT_MONO, fontSize: 10, letterSpacing: 0.4, color: T.crop, marginBottom: 3 }}>
          PASO {i + 1} DE {pasos.length}
        </div>
        <div style={{ fontFamily: FONT_DISPLAY, fontSize: 14.5, fontWeight: 700, color: T.ink, marginBottom: 6 }}>{paso.titulo}</div>
        <p style={{ margin: 0, fontFamily: FONT_SANS, fontSize: 13, lineHeight: 1.55, color: T.inkSoft }}>{paso.explicacion}</p>
        {paso.consejo && (
          <p style={{ margin: "8px 0 0", padding: "6px 9px", background: T.cropSoft, borderRadius: 4, fontFamily: FONT_SANS, fontSize: 12, lineHeight: 1.45, color: T.crop }}>
            {paso.consejo}
          </p>
        )}
        {!rect && paso.siNoEsta && (
          <p style={{ margin: "8px 0 0", fontFamily: FONT_SANS, fontSize: 11.5, lineHeight: 1.45, color: T.muted }}>{paso.siNoEsta}</p>
        )}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginTop: 12 }}>
          <button onClick={anterior} disabled={i === 0} style={{ ...boton(false), opacity: i === 0 ? 0.4 : 1 }}>
            <ChevronLeft size={13} /> anterior
          </button>
          {!esMovil && <span style={{ fontFamily: FONT_MONO, fontSize: 10, color: T.faint }}>← → · Esc</span>}
          <button onClick={siguiente} style={boton(true)}>
            {ultimo ? "terminar" : "siguiente"} {!ultimo && <ChevronRight size={13} />}
          </button>
        </div>
      </div>
    </>
  );
}
