/**
 * Panel lateral del bloque seleccionado: riego largo, patrón de horas y notas
 * en un solo lugar fijo a la derecha de la planilla (antes eran dos ventanas
 * emergentes: la de la fila y la de la celda). Solo dibuja y arma los valores:
 * guardar sigue siendo cosa de los hooks, vía las funciones que recibe.
 */
import { useEffect, useMemo, useState } from "react";
import { Plus, X } from "lucide-react";
import { FONT_MONO, FONT_SANS, SOMBRA, T, VELO } from "@/design/tokens";
import type { AnotacionCelda, Bloque, ColorCelda, PlanSemana } from "@/api";
import { COLOR_CELDA, COLORES_CELDA } from "@/lib/coloresCelda";
import { etiquetaDiaCorta, NOM_MES, type Semana } from "@/lib/semana";
import type { RiegoLargoPatch } from "./hooks/useRiegoLargo";

export type RiegoLargoInfo = {
  ultimo: string | null;
  proximo: string | null;
  diasParaProximo: number | null;
  frecuenciaDias: number;
} | null;

/** Celda cuya nota se está editando en el panel. */
export type CeldaNota = { lunes: string; dia: number };

const CICLO_LARGO_DEFAULT = 15;
const NOM_DIA_PATRON = ["L", "M", "M", "J", "V", "S", "D"];
export const ANCHO_PANEL = 304;

/** "vie 9 oct" */
export function diaConMes(iso: string): string {
  const { dia, num } = etiquetaDiaCorta(iso);
  return `${dia} ${num} ${NOM_MES[Number(iso.slice(5, 7)) - 1]}`;
}

export function PanelBloque({
  bloque,
  ficha,
  semanas,
  planes,
  celda,
  onEditarCelda,
  onGuardarAnotacion,
  onAplicar,
  onGuardarRiegoLargo,
  onCerrar,
  altoMaximo,
  movil = false,
}: {
  /** En teléfono el panel sube desde abajo, sobre la planilla, en vez de ir al lado. */
  movil?: boolean;
  bloque: Bloque;
  ficha: RiegoLargoInfo;
  semanas: Semana[];
  planes: Record<string, PlanSemana>;
  celda: CeldaNota | null;
  onEditarCelda: (c: CeldaNota | null) => void;
  onGuardarAnotacion: (lunes: string, dia: number, a: AnotacionCelda) => void;
  onAplicar: (patron: (dia: number) => number | null) => void;
  onGuardarRiegoLargo: (patch: RiegoLargoPatch) => void;
  onCerrar: () => void;
  altoMaximo: string;
}) {
  // Escape cierra el panel (salvo que se esté escribiendo una nota: ahí
  // primero cierra la nota, como cualquier editor).
  useEffect(() => {
    const alTeclear = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (celda) onEditarCelda(null);
      else onCerrar();
    };
    window.addEventListener("keydown", alTeclear);
    return () => window.removeEventListener("keydown", alTeclear);
  }, [celda, onEditarCelda, onCerrar]);

  const notas = useMemo(() => {
    const out: { lunes: string; dia: number; fecha: string; anot: AnotacionCelda }[] = [];
    for (const s of semanas) {
      const p = planes[s.lunes];
      if (!p) continue;
      for (let d = 0; d < 7; d++) {
        const anot = p.anotaciones[`${bloque.id}|${d}`];
        if (anot && (anot.color || anot.nota)) out.push({ lunes: s.lunes, dia: d, fecha: s.dias[d], anot });
      }
    }
    return out;
  }, [semanas, planes, bloque.id]);

  const semanaCelda = celda ? semanas.find((s) => s.lunes === celda.lunes) : undefined;
  const planCelda = celda ? planes[celda.lunes] : undefined;

  return (
    <>
    {movil && <div onClick={onCerrar} style={{ position: "fixed", inset: 0, zIndex: 50, background: VELO }} />}
    <aside
      aria-label={`Bloque ${bloque.codigo}`}
      className={movil ? "hoja-movil" : undefined}
      style={
        movil
          ? {
              position: "fixed",
              left: 0,
              right: 0,
              bottom: 0,
              zIndex: 51,
              maxHeight: "82dvh",
              overflowY: "auto",
              background: T.surface,
              borderRadius: "14px 14px 0 0",
              boxShadow: "0 -10px 30px rgba(21,33,63,0.25)",
              paddingBottom: "env(safe-area-inset-bottom)",
            }
          : {
              width: ANCHO_PANEL,
              flexShrink: 0,
              position: "sticky",
              top: 14,
              maxHeight: altoMaximo,
              overflowY: "auto",
              background: T.surface,
              border: `1px solid ${T.line}`,
              borderRadius: 4,
              boxShadow: SOMBRA,
            }
      }
    >
      <header
        style={{
          position: "sticky",
          top: 0,
          zIndex: 1,
          display: "flex",
          alignItems: "center",
          gap: 10,
          padding: "11px 12px 11px 16px",
          background: T.navySoft,
          borderBottom: `1px solid ${T.line}`,
        }}
      >
        <span style={{ fontFamily: FONT_MONO, fontSize: 16, fontWeight: 600, color: T.navy, letterSpacing: 0.3 }}>
          {bloque.codigo}
        </span>
        <span style={{ fontFamily: FONT_SANS, fontSize: 12, color: T.inkSoft }}>
          Sector {bloque.sector}
          {bloque.superficieHa != null ? ` · ${bloque.superficieHa.toLocaleString("es-CL")} ha` : ""}
        </span>
        <div style={{ flex: 1 }} />
        <button
          onClick={onCerrar}
          aria-label="Cerrar panel"
          title="Cerrar (Esc)"
          className="btn-icono"
          style={{
            display: "grid",
            placeItems: "center",
            width: movil ? 44 : 28,
            height: movil ? 44 : 28,
            border: "none",
            borderRadius: 4,
            background: "transparent",
            color: T.inkSoft,
            cursor: "pointer",
          }}
        >
          <X size={17} />
        </button>
      </header>

      {ficha && <SeccionRiegoLargo key={bloque.id} ficha={ficha} onGuardar={onGuardarRiegoLargo} />}

      <SeccionPatron
        key={`patron-${bloque.id}`}
        horasNormales={bloque.horasNormales ?? 2}
        nSemanas={semanas.length}
        onAplicar={onAplicar}
      />

      <section style={{ ...seccion, borderBottom: "none" }}>
        <h3 style={titulo}>Notas</h3>
        {celda && semanaCelda && planCelda ? (
          <EditorNota
            key={`${celda.lunes}|${celda.dia}`}
            fecha={semanaCelda.dias[celda.dia]}
            valor={planCelda.anotaciones[`${bloque.id}|${celda.dia}`] ?? { color: null, nota: "" }}
            onGuardar={(a) => {
              onGuardarAnotacion(celda.lunes, celda.dia, a);
              onEditarCelda(null);
            }}
            onCancelar={() => onEditarCelda(null)}
          />
        ) : (
          <>
            {notas.map((n) => (
              <button
                key={`${n.lunes}|${n.dia}`}
                onClick={() => onEditarCelda({ lunes: n.lunes, dia: n.dia })}
                className="fila-nota"
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 9,
                  width: "100%",
                  textAlign: "left",
                  background: "none",
                  border: "none",
                  borderRadius: 4,
                  padding: "6px 6px",
                  margin: "0 -6px 2px",
                  cursor: "pointer",
                  fontFamily: FONT_SANS,
                }}
              >
                <span
                  style={{
                    width: 10,
                    height: 10,
                    borderRadius: 999,
                    marginTop: 4,
                    flexShrink: 0,
                    background: n.anot.color ? COLOR_CELDA[n.anot.color].punto : T.ink,
                  }}
                />
                <span style={{ minWidth: 0 }}>
                  <span style={{ display: "block", fontSize: 11.5, color: T.muted }}>{diaConMes(n.fecha)}</span>
                  <span style={{ display: "block", fontSize: 12.5, color: T.ink, lineHeight: 1.4, overflowWrap: "anywhere" }}>
                    {n.anot.nota || <span style={{ color: T.faint }}>solo color</span>}
                  </span>
                </span>
              </button>
            ))}
            <AgregarNota semanas={semanas} onElegir={onEditarCelda} />
          </>
        )}
      </section>
    </aside>
    </>
  );
}

/* --------------------------------------------------------------- riego largo */

function SeccionRiegoLargo({
  ficha,
  onGuardar,
}: {
  ficha: NonNullable<RiegoLargoInfo>;
  onGuardar: (patch: RiegoLargoPatch) => void;
}) {
  const [proximoEdit, setProximoEdit] = useState(ficha.proximo ?? "");
  useEffect(() => setProximoEdit(ficha.proximo ?? ""), [ficha.proximo]);
  const proximoCambio = proximoEdit !== (ficha.proximo ?? "");

  const [frecuenciaEdit, setFrecuenciaEdit] = useState(ficha.frecuenciaDias ?? CICLO_LARGO_DEFAULT);
  useEffect(() => setFrecuenciaEdit(ficha.frecuenciaDias ?? CICLO_LARGO_DEFAULT), [ficha.frecuenciaDias]);
  const frecuenciaCambio = frecuenciaEdit !== (ficha.frecuenciaDias ?? CICLO_LARGO_DEFAULT);

  const hayCambio = proximoCambio || frecuenciaCambio;
  const puedeGuardar = frecuenciaCambio || (proximoCambio && proximoEdit !== "");

  const guardar = () => {
    const patch: RiegoLargoPatch = {};
    if (proximoCambio) patch.proximo = proximoEdit || null;
    if (frecuenciaCambio) patch.frecuenciaDias = frecuenciaEdit;
    onGuardar(patch);
  };
  const deshacer = () => {
    setProximoEdit(ficha.proximo ?? "");
    setFrecuenciaEdit(ficha.frecuenciaDias ?? CICLO_LARGO_DEFAULT);
  };

  const vencido = (ficha.diasParaProximo ?? 1) < 0;

  return (
    <section style={seccion}>
      <h3 style={titulo}>Riego largo</h3>
      <div style={{ display: "grid", gridTemplateColumns: "64px 1fr", rowGap: 8, alignItems: "center", fontFamily: FONT_SANS, fontSize: 12.5, color: T.muted }}>
        {ficha.ultimo && (
          <>
            <span>Último</span>
            <span style={{ fontFamily: FONT_MONO, color: T.ink }}>{diaConMes(ficha.ultimo)}</span>
          </>
        )}
        <span>Próximo</span>
        <span style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <input
            type="date"
            value={proximoEdit}
            onChange={(e) => setProximoEdit(e.target.value)}
            aria-label="Próximo riego largo"
            style={{ ...campo, color: vencido ? T.alert : T.soil, borderColor: vencido ? T.alert : T.soil, background: vencido ? T.alertSoft : T.soilSoft }}
          />
          {!proximoCambio && ficha.diasParaProximo != null && (
            <span style={{ fontSize: 11.5, color: vencido ? T.alert : T.muted }}>
              {ficha.diasParaProximo < 0
                ? `vencido hace ${-ficha.diasParaProximo} d`
                : ficha.diasParaProximo === 0
                  ? "hoy"
                  : `en ${ficha.diasParaProximo} d`}
            </span>
          )}
        </span>
        <span>Cada</span>
        <span style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <input
            type="number"
            min={1}
            step={1}
            value={frecuenciaEdit}
            onChange={(e) => setFrecuenciaEdit(Math.max(1, Math.round(Number(e.target.value) || CICLO_LARGO_DEFAULT)))}
            aria-label="Ciclo de riego largo en días"
            style={{ ...campo, width: 52, textAlign: "center" }}
          />
          días
        </span>
      </div>
      {hayCambio && (
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 12 }}>
          <button onClick={guardar} disabled={!puedeGuardar} style={botonPrimario(puedeGuardar)}>
            Guardar riego largo
          </button>
          <button onClick={deshacer} style={botonTexto}>
            Deshacer
          </button>
        </div>
      )}
    </section>
  );
}

/* ----------------------------------------------------------- patrón de horas */

function SeccionPatron({
  horasNormales,
  nSemanas,
  onAplicar,
}: {
  horasNormales: number;
  nSemanas: number;
  onAplicar: (patron: (dia: number) => number | null) => void;
}) {
  const [horas, setHoras] = useState(horasNormales);
  const [modo, setModo] = useState<"frecuencia" | "dias">("frecuencia");
  const [cada, setCada] = useState(2);
  const [dias, setDias] = useState<boolean[]>([false, false, false, false, false, false, false]);

  const aplicar = () => {
    if (modo === "frecuencia") onAplicar((d) => (d % Math.max(1, cada) === 0 ? horas : null));
    else onAplicar((d) => (dias[d] ? horas : null));
  };

  return (
    <section style={seccion}>
      <h3 style={titulo}>Patrón de horas</h3>
      <label style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12, fontFamily: FONT_SANS, fontSize: 12.5, color: T.muted }}>
        Horas
        <input
          type="number"
          step={0.5}
          min={0}
          value={horas}
          onChange={(e) => setHoras(Math.max(0, Number(e.target.value.replace(",", "."))))}
          style={{ ...campo, width: 64, textAlign: "center", fontSize: 13 }}
        />
      </label>

      <div style={{ display: "flex", marginBottom: 10 }}>
        <button onClick={() => setModo("frecuencia")} style={segmento(modo === "frecuencia", "izq")}>
          Cada N días
        </button>
        <button onClick={() => setModo("dias")} style={segmento(modo === "dias", "der")}>
          Días fijos
        </button>
      </div>

      {modo === "frecuencia" ? (
        <div style={{ display: "flex", gap: 6 }}>
          {[1, 2, 3, 4].map((n) => (
            <button key={n} onClick={() => setCada(n)} style={opcion(cada === n)}>
              {n} d
            </button>
          ))}
        </div>
      ) : (
        <div style={{ display: "flex", gap: 4 }}>
          {NOM_DIA_PATRON.map((n, d) => (
            <button
              key={d}
              onClick={() => setDias((prev) => prev.map((x, i) => (i === d ? !x : x)))}
              style={opcion(dias[d])}
            >
              {n}
            </button>
          ))}
        </div>
      )}

      <p style={{ fontFamily: FONT_SANS, fontSize: 11.5, color: T.muted, margin: "12px 0", lineHeight: 1.45 }}>
        Se aplica a este bloque en {nSemanas === 1 ? "la semana visible" : `las ${nSemanas} semanas visibles`}. No pisa
        riegos ya registrados.
      </p>

      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <button onClick={() => onAplicar(() => null)} style={botonTexto}>
          Vaciar fila
        </button>
        <button onClick={aplicar} style={botonPrimario(true)}>
          Aplicar
        </button>
      </div>
    </section>
  );
}

/* --------------------------------------------------------------------- notas */

function AgregarNota({ semanas, onElegir }: { semanas: Semana[]; onElegir: (c: CeldaNota) => void }) {
  return (
    <label
      className="fila-nota"
      style={{
        position: "relative",
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        fontFamily: FONT_SANS,
        fontSize: 12.5,
        fontWeight: 500,
        color: T.water,
        borderRadius: 4,
        padding: "5px 6px",
        margin: "2px -6px 0",
        cursor: "pointer",
      }}
    >
      <Plus size={14} />
      Agregar nota
      {/* El selector nativo va encima, invisible: elegir el día abre el editor. */}
      <select
        value=""
        onChange={(e) => {
          const [lunes, dia] = e.target.value.split("|");
          if (lunes) onElegir({ lunes, dia: Number(dia) });
        }}
        aria-label="Agregar nota en un día"
        style={{ position: "absolute", inset: 0, width: "100%", height: "100%", opacity: 0, cursor: "pointer" }}
      >
        <option value="" disabled>
          Elegir día
        </option>
        {semanas.map((s) => (
          <optgroup key={s.lunes} label={`Semana ${s.numero}`}>
            {s.dias.map((d, i) => (
              <option key={d} value={`${s.lunes}|${i}`}>
                {diaConMes(d)}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
    </label>
  );
}

function EditorNota({
  fecha,
  valor,
  onGuardar,
  onCancelar,
}: {
  fecha: string;
  valor: AnotacionCelda;
  onGuardar: (a: AnotacionCelda) => void;
  onCancelar: () => void;
}) {
  const [color, setColor] = useState<ColorCelda | null>(valor.color);
  const [nota, setNota] = useState(valor.nota);

  return (
    <div style={{ border: `1px solid ${T.line}`, borderRadius: 5, padding: 12, background: T.bg }}>
      <div style={{ fontFamily: FONT_SANS, fontSize: 12.5, fontWeight: 600, color: T.ink, marginBottom: 10 }}>
        {diaConMes(fecha)}
      </div>
      <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
        {COLORES_CELDA.map((c) => (
          <button
            key={c}
            onClick={() => setColor((prev) => (prev === c ? null : c))}
            title={c}
            aria-label={`Color ${c}`}
            aria-pressed={color === c}
            style={{
              width: 28,
              height: 28,
              borderRadius: 999,
              background: COLOR_CELDA[c].bg,
              border: `2px solid ${color === c ? COLOR_CELDA[c].borde : "transparent"}`,
              boxShadow: `inset 0 0 0 1px ${COLOR_CELDA[c].borde}`,
              cursor: "pointer",
            }}
          />
        ))}
      </div>
      <textarea
        value={nota}
        onChange={(e) => setNota(e.target.value)}
        placeholder="Nota"
        rows={3}
        autoFocus
        style={{
          width: "100%",
          resize: "vertical",
          fontFamily: FONT_SANS,
          fontSize: 12.5,
          color: T.ink,
          background: T.surface,
          border: `1px solid ${T.line}`,
          borderRadius: 4,
          padding: "7px 8px",
          boxSizing: "border-box",
        }}
      />
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 10 }}>
        <button onClick={() => onGuardar({ color: null, nota: "" })} style={botonTexto}>
          Limpiar
        </button>
        <div style={{ flex: 1 }} />
        <button onClick={onCancelar} style={botonTexto}>
          Cancelar
        </button>
        <button onClick={() => onGuardar({ color, nota })} style={botonPrimario(true)}>
          Listo
        </button>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------- estilos */

const seccion: React.CSSProperties = {
  padding: "14px 16px 16px",
  borderBottom: `1px solid ${T.lineSoft}`,
};
const titulo: React.CSSProperties = {
  fontFamily: FONT_SANS,
  fontSize: 12.5,
  fontWeight: 600,
  color: T.inkSoft,
  margin: "0 0 10px",
};
const campo: React.CSSProperties = {
  fontFamily: FONT_MONO,
  fontSize: 12.5,
  color: T.ink,
  background: T.bg,
  border: `1px solid ${T.line}`,
  borderRadius: 4,
  padding: "4px 7px",
};
const botonTexto: React.CSSProperties = {
  fontFamily: FONT_SANS,
  fontSize: 12.5,
  color: T.muted,
  background: "none",
  border: "none",
  padding: "4px 0",
  cursor: "pointer",
};

function botonPrimario(habilitado: boolean): React.CSSProperties {
  return {
    fontFamily: FONT_SANS,
    fontSize: 12.5,
    fontWeight: 600,
    color: "#fff",
    background: habilitado ? T.crop : T.faint,
    border: "none",
    borderRadius: 4,
    padding: "6px 16px",
    cursor: habilitado ? "pointer" : "not-allowed",
  };
}

function segmento(activo: boolean, lado: "izq" | "der"): React.CSSProperties {
  return {
    flex: 1,
    fontFamily: FONT_SANS,
    fontSize: 12.5,
    fontWeight: activo ? 600 : 400,
    color: activo ? T.crop : T.inkSoft,
    background: activo ? T.cropSoft : T.surface,
    border: `1px solid ${activo ? T.crop : T.line}`,
    borderRadius: lado === "izq" ? "4px 0 0 4px" : "0 4px 4px 0",
    marginLeft: lado === "der" ? -1 : 0,
    position: "relative",
    zIndex: activo ? 1 : 0,
    padding: "6px 4px",
    cursor: "pointer",
  };
}

function opcion(activa: boolean): React.CSSProperties {
  return {
    flex: 1,
    fontFamily: FONT_MONO,
    fontSize: 12.5,
    color: activa ? "#fff" : T.inkSoft,
    background: activa ? T.crop : T.surface,
    border: `1px solid ${activa ? T.crop : T.line}`,
    borderRadius: 4,
    padding: "6px 0",
    cursor: "pointer",
  };
}
