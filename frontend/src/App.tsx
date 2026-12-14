import { LazyMotion, domAnimation } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { FONT_IMPORT_URL, FONT_SANS, T } from "@/design/tokens";
import { CampoProvider, useCampo } from "@/context/CampoProvider";
import { AuthProvider, useAuth } from "@/context/AuthProvider";
import { Sidebar, type ModuloId } from "@/layout/Sidebar";
import { Resumen } from "@/modules/resumen/Resumen";
import { Planificacion } from "@/modules/planificacion/Planificacion";
import { RiegoAutomatizado } from "@/modules/riego/RiegoAutomatizado";
import { EstacionClimatica } from "@/modules/clima/EstacionClimatica";
import { Fertilizacion } from "@/modules/fertilizacion/Fertilizacion";
import { Turnos } from "@/modules/turnos/Turnos";
import { Usuarios } from "@/modules/usuarios/Usuarios";
import { AyudaProvider } from "@/context/ayuda";
import { Recorrido } from "@/design/Recorrido";
import { PASOS_AYUDA } from "@/lib/ayuda";
import { CambioObligatorio, Cargando, Login, Restablecer, ServicioCaido, SesionVencida } from "@/modules/auth/PantallasAuth";

function Contenido({ modulo }: { modulo: ModuloId }) {
  const { campoId, cargando } = useCampo();
  if (modulo === "usuarios") return <Usuarios />;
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
    case "fertilizacion":
      return <Fertilizacion key={campoId} />;
    case "turnos":
      return <Turnos key={campoId} />;
    case "clima":
      return <EstacionClimatica key={campoId} />;
  }
}

/** Menú + módulo activo. En teléfono el menú pasa arriba (ver `Sidebar` y `.app-marco`). */
export function Layout() {
  const [modulo, setModulo] = useState<ModuloId>("planificacion");
  return (
    // Las animaciones (`m.*`) necesitan este proveedor: sin él se quedan en su estado inicial (invisibles).
    <LazyMotion features={domAnimation}>
      <AyudaProvider>
        <div className="app-marco">
          <Sidebar activo={modulo} onNavegar={setModulo} />
          <Contenido modulo={modulo} />
        </div>
        <Recorrido key={modulo} seccion={modulo} pasos={PASOS_AYUDA[modulo]} />
      </AyudaProvider>
    </LazyMotion>
  );
}

/** Token de "olvidé mi contraseña" que llega en el enlace del correo. */
function tokenRestablecer(): string | null {
  return new URLSearchParams(window.location.search).get("restablecer");
}

function Puerta() {
  const { usuario, cargando, servicioCaido, reintentarSesion, expirada } = useAuth();
  const app = useRef<HTMLDivElement>(null);
  // Con la sesión vencida la app sigue montada detrás, pero no se puede tocar ni llegar con el teclado.
  useEffect(() => {
    if (app.current) app.current.inert = expirada;
  }, [expirada]);
  const [token, setToken] = useState(tokenRestablecer);

  if (token) {
    return (
      <Restablecer
        token={token}
        alTerminar={() => {
          window.history.replaceState(null, "", window.location.pathname);
          setToken(null);
        }}
      />
    );
  }
  if (cargando) return <Cargando />;
  if (servicioCaido && !usuario) return <ServicioCaido alReintentar={reintentarSesion} />;
  if (!usuario) return <Login />;
  return (
    <>
      <div ref={app} style={{ display: "contents" }}>
        {usuario.debeCambiarPassword ? (
          <CambioObligatorio />
        ) : (
          <CampoProvider key={usuario.id}>
            <Layout />
          </CampoProvider>
        )}
      </div>
      {expirada && <SesionVencida />}
    </>
  );
}

export function App() {
  return (
    <div style={{ background: T.bg, minHeight: "100vh", fontFamily: FONT_SANS }}>
      <link rel="stylesheet" href={FONT_IMPORT_URL} />
      <AuthProvider>
        <Puerta />
      </AuthProvider>
    </div>
  );
}
