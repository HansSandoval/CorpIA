/**
 * Pago del mes por persona: las columnas CS–DN de la hoja «NOVIEMBRE 26».
 * Todo sale de la hoja de turnos y cada celda se puede corregir a mano
 * (vacía = vuelve a lo automático).
 */
import { Fragment } from "react";
import type { CampoPagoTurnos } from "@/api";
import { FONT_MONO, FONT_SANS, T } from "@/design/tokens";
import type { FilaPago } from "@/lib/turnos";
import { CeldaEditable, leerDecimal, leerNum, num, pesos, td, th } from "./comun";

type Clave = keyof FilaPago["v"];
interface Col {
  k: Clave;
  letra: string;
  titulo: string;
  tipo: "n" | "h" | "$" | "%" | "txt";
  editable: boolean;
  ancho: number;
  fuerte?: boolean;
}

const GRUPOS: { titulo: string; cols: Col[] }[] = [
  {
    titulo: "turnos",
    cols: [
      { k: "CT", letra: "CT", titulo: "horas extra", tipo: "h", editable: true, ancho: 58 },
      { k: "CU", letra: "CU", titulo: "a pagar HE", tipo: "h", editable: true, ancho: 58 },
      { k: "CO", letra: "CO", titulo: "N° 12.000", tipo: "n", editable: true, ancho: 50 },
      { k: "CV", letra: "CV", titulo: "turno 12.000", tipo: "$", editable: true, ancho: 74 },
      { k: "CP", letra: "CP", titulo: "N° 5.500", tipo: "n", editable: true, ancho: 50 },
      { k: "CW", letra: "CW", titulo: "turno 5.500", tipo: "$", editable: true, ancho: 70 },
      { k: "CX", letra: "CX", titulo: "bono de turnos", tipo: "$", editable: false, ancho: 86 },
      { k: "CY", letra: "CY", titulo: "% AFP", tipo: "%", editable: true, ancho: 54 },
      { k: "CZ", letra: "CZ", titulo: "imposiciones", tipo: "$", editable: false, ancho: 76 },
      { k: "DA", letra: "DA", titulo: "bono + imposiciones", tipo: "$", editable: false, ancho: 84, fuerte: true },
    ],
  },
  {
    titulo: "colación y movilización",
    cols: [
      { k: "DB", letra: "DB", titulo: "N° colación", tipo: "n", editable: true, ancho: 56 },
      { k: "DC", letra: "DC", titulo: "colación", tipo: "$", editable: true, ancho: 66 },
      { k: "DD", letra: "DD", titulo: "N° mov. turno", tipo: "n", editable: true, ancho: 60 },
      { k: "DE", letra: "DE", titulo: "mov. turno", tipo: "$", editable: true, ancho: 70 },
      { k: "DF", letra: "DF", titulo: "N° mov. helada", tipo: "n", editable: true, ancho: 62 },
      { k: "DG", letra: "DG", titulo: "mov. helada", tipo: "$", editable: true, ancho: 70 },
      { k: "DH", letra: "DH", titulo: "N° mov. día", tipo: "n", editable: true, ancho: 56 },
      { k: "DI", letra: "DI", titulo: "mov. día normal", tipo: "$", editable: true, ancho: 74 },
    ],
  },
  {
    titulo: "otro bono",
    cols: [
      { k: "DJ", letra: "DJ", titulo: "bono líquido", tipo: "$", editable: true, ancho: 76 },
      { k: "DK", letra: "DK", titulo: "% AFP+Fonasa", tipo: "%", editable: true, ancho: 62 },
      { k: "DL", letra: "DL", titulo: "imposiciones", tipo: "$", editable: false, ancho: 76 },
      { k: "DM", letra: "DM", titulo: "$ imponible", tipo: "$", editable: false, ancho: 84, fuerte: true },
      { k: "DN", letra: "DN", titulo: "nombre del bono", tipo: "txt", editable: true, ancho: 150 },
    ],
  },
];

const texto = (c: Col, v: number | string) =>
  c.tipo === "txt" ? String(v) : c.tipo === "$" ? pesos(v as number) : c.tipo === "%" ? `${num((v as number) * 100)}%` : num(v as number);
const crudo = (c: Col, v: number | string) =>
  c.tipo === "txt" ? String(v) : c.tipo === "%" ? num((v as number) * 100) : c.tipo === "$" ? String(Math.round(v as number)) : num(v as number);

function leer(c: Col, s: string): number | string | null {
  if (c.tipo === "txt") return s.trim() || null;
  if (c.tipo === "$") return leerNum(s);
  const n = leerDecimal(s);
  if (n == null) return null;
  return c.tipo === "%" ? n / 100 : n;
}

export function PagoTurnos({
  filas,
  soloLectura,
  alCambiar,
}: {
  filas: FilaPago[];
  soloLectura: boolean;
  alCambiar: (personaId: string, campo: CampoPagoTurnos, valor: number | string | null, nombre: string) => void;
}) {
  const maxBono = Math.max(1, ...filas.map((f) => f.v.CX));
  const total = (k: Clave) => filas.reduce((s, f) => s + (typeof f.v[k] === "number" ? (f.v[k] as number) : 0), 0);
  const sinTotal = new Set<Clave>(["CY", "DK", "DN"]);

  return (
    <div style={{ overflowX: "auto" }}>
      <table style={{ borderCollapse: "separate", borderSpacing: 0 }}>
        <thead>
          <tr>
            <th style={{ ...th, ...pegado, textAlign: "left", borderBottom: "none" }} />
            {GRUPOS.map((g) => (
              <th
                key={g.titulo}
                colSpan={g.cols.length}
                style={{ ...th, color: T.ink, fontFamily: FONT_SANS, fontWeight: 600, fontSize: 11, borderLeft: `1px solid ${T.line}`, textAlign: "left", padding: "6px 8px" }}
              >
                {g.titulo}
              </th>
            ))}
          </tr>
          <tr>
            <th style={{ ...th, ...pegado, textAlign: "left", color: T.faint, fontSize: 9, borderBottom: "none", paddingBottom: 0 }}>CS</th>
            {GRUPOS.map((g) =>
              g.cols.map((c, i) => (
                <th key={c.k} style={{ ...th, color: T.faint, fontSize: 9, borderBottom: "none", paddingBottom: 0, borderLeft: i === 0 ? `1px solid ${T.line}` : undefined }}>
                  {c.letra}
                </th>
              )),
            )}
          </tr>
          <tr>
            <th style={{ ...th, ...pegado, textAlign: "left", paddingTop: 1 }}>nombre</th>
            {GRUPOS.map((g) =>
              g.cols.map((c, i) => (
                <th
                  key={c.k}
                  style={{ ...th, paddingTop: 1, minWidth: c.ancho, whiteSpace: "normal", lineHeight: 1.2, borderLeft: i === 0 ? `1px solid ${T.line}` : undefined }}
                >
                  {c.titulo}
                </th>
              )),
            )}
          </tr>
        </thead>
        <tbody>
          {filas.map((f) => (
            <tr key={f.persona.id}>
              <td style={{ ...td, ...pegado, textAlign: "left", padding: "0 10px", fontFamily: FONT_SANS, color: T.ink, fontWeight: 500 }}>
                {f.persona.nombre}
              </td>
              {GRUPOS.map((g) =>
                g.cols.map((c, i) => {
                  const v = f.v[c.k];
                  const borde = i === 0 ? `1px solid ${T.line}` : undefined;
                  if (!c.editable) {
                    return (
                      <td key={c.k} style={{ ...td, borderLeft: borde, textAlign: "right", padding: "0 6px", color: c.fuerte ? T.ink : T.inkSoft, fontWeight: c.fuerte ? 600 : 400, position: "relative" }}>
                        {c.k === "CX" && f.persona.rotacion && (
                          <span
                            aria-hidden
                            style={{ position: "absolute", left: 6, right: 6, bottom: 2, height: 2, background: T.lineSoft }}
                          >
                            <span style={{ display: "block", height: 2, width: `${((v as number) / maxBono) * 100}%`, background: T.crop }} />
                          </span>
                        )}
                        {texto(c, v)}
                      </td>
                    );
                  }
                  return (
                    <td key={c.k} style={{ ...td, borderLeft: borde }}>
                      <CeldaEditable
                        ancho={c.ancho}
                        alinear={c.tipo === "txt" ? "left" : "right"}
                        texto={texto(c, v)}
                        crudo={crudo(c, v)}
                        manual={!!f.manual[c.k as CampoPagoTurnos]}
                        soloLectura={soloLectura}
                        alConfirmar={(s) => alCambiar(f.persona.id, c.k as CampoPagoTurnos, leer(c, s), f.persona.nombre)}
                        alRevertir={() => alCambiar(f.persona.id, c.k as CampoPagoTurnos, null, f.persona.nombre)}
                      />
                    </td>
                  );
                }),
              )}
            </tr>
          ))}
          <tr>
            <td style={{ ...td, ...pegado, textAlign: "left", padding: "0 10px", fontFamily: FONT_SANS, fontWeight: 600, color: T.ink, borderTop: `1px solid ${T.line}` }}>
              total
            </td>
            {GRUPOS.map((g) =>
              g.cols.map((c, i) => (
                <Fragment key={c.k}>
                  <td
                    style={{
                      ...td,
                      borderTop: `1px solid ${T.line}`,
                      borderLeft: i === 0 ? `1px solid ${T.line}` : undefined,
                      textAlign: "right",
                      padding: "0 6px",
                      fontWeight: 600,
                      color: T.ink,
                      fontFamily: FONT_MONO,
                    }}
                  >
                    {sinTotal.has(c.k) ? "" : texto(c, total(c.k))}
                  </td>
                </Fragment>
              )),
            )}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

const pegado: React.CSSProperties = { position: "sticky", left: 0, zIndex: 1, background: T.surface, minWidth: 160, borderRight: `1px solid ${T.line}` };
