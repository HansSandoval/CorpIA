/**
 * Copia al frontend la lógica pura del backend que también necesita el modo
 * mock (comparación plan vs. real, indicadores, simulador y secciones del
 * resumen), ajustando solo los imports. Así las dos copias no se separan:
 * se edita el archivo del backend y se corre `npm run portar-logica`.
 */
const fs = require("node:fs");
const path = require("node:path");

const BACK = path.join(__dirname, "..", "..", "backend", "src");
const LIB = path.join(__dirname, "..", "src", "lib");

const ARCHIVOS = [
  ["riego/comparacion.logic.ts", "comparacionRiego.ts"],
  ["riego/cumplimiento.logic.ts", "cumplimientoRiego.ts"],
  ["riego/simulador.logic.ts", "simuladorRiego.ts"],
  ["resumen/formato.ts", "formatoResumen.ts"],
  ["resumen/secciones/riego.logic.ts", "seccionRiego.ts"],
  ["resumen/secciones/clima.logic.ts", "seccionClima.ts"],
];

const IMPORTS = [
  [/from "(\.\.\/)+contracts"/g, 'from "@/api/types"'],
  [/from "\.\/comparacion\.logic"/g, 'from "./comparacionRiego"'],
  [/from "\.\.\/formato"/g, 'from "./formatoResumen"'],
];

for (const [origen, destino] of ARCHIVOS) {
  let src = fs.readFileSync(path.join(BACK, origen), "utf8");
  for (const [re, rep] of IMPORTS) src = src.replace(re, rep);
  const cabecera = `// GENERADO desde backend/src/${origen} por scripts/portar-logica-backend.cjs — no editar acá.\n`;
  fs.writeFileSync(path.join(LIB, destino), cabecera + src);
  console.log(`${origen} -> src/lib/${destino}`);
}
