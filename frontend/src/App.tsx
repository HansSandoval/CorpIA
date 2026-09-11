import { useState } from "react";
import { FONT_IMPORT_URL, FONT_SANS, T } from "@/design/tokens";
import { CampoProvider, useCampo } from "@/context/CampoProvider";
import { Sidebar, type ModuloId } from "@/layout/Sidebar";
import { Resumen } from "@/modules/resumen/Resumen";
import { Planificacion } from "@/modules/planificacion/Planificacion";
import { RiegoAutomatizado } from "@/modules/riego/RiegoAutomatizado";
import { EstacionClimatica } from "@/modules/clima/EstacionClimatica";

function Contenido({ modulo }: { modulo: ModuloId }) {
  const { campoId, cargando } = useCampo();
  if (cargando && !campoId) {
    return <div style={{ padding: 40, fontFamily: FONT_SANS, color: T.muted }}>Cargando…</div>;
  }
  switch (modulo) {
    case "resumen":
      return <Resumen key={campoId} />;
    case "planificacion":
      return <Planificacion key={campoId} />;
    case "riego":
      return <RiegoAutomatizado key={campoId} />;
    case "clima":
      return <EstacionClimatica key={campoId} />;
  }
}

function Layout() {
  const [modulo, setModulo] = useState<ModuloId>("planificacion");
  return (
    <div style={{ background: T.bg, minHeight: "100vh", fontFamily: FONT_SANS }}>
      <link rel="stylesheet" href={FONT_IMPORT_URL} />
      <div style={{ display: "flex" }}>
        <Sidebar activo={modulo} onNavegar={setModulo} />
        <Contenido modulo={modulo} />
      </div>
    </div>
  );
}

export function App() {
  return (
    <CampoProvider>
      <Layout />
    </CampoProvider>
  );
}
