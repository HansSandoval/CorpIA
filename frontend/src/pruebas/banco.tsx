/**
 * Banco de pruebas: monta la app real (menú + todos los módulos) con datos
 * ficticios (`VITE_USE_MOCK`) y un usuario de mentira — sin backend, sin login
 * y sin tocar la base. Lo que se edita acá queda en el `localStorage` del
 * navegador de pruebas. Sirve para revisar cada pantalla en computador y en
 * teléfono.
 *
 * Solo existe en el servidor de desarrollo: `vite build` no lo incluye (la
 * app publicada entra por `index.html`).
 *
 *   npm run dev -- --mode prueba --port 5199
 *   http://localhost:5199/prueba.html            (administrador)
 *   http://localhost:5199/prueba.html?lectura=1  (solo lectura)
 *   http://localhost:5199/                       (pantalla de login real)
 */
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Layout } from "@/App";
import { usuariosApi } from "@/api/auth";
import { USE_MOCK } from "@/api/client";
import type { EntradaAuditoria, UsuarioAdmin } from "@/api";
import { AuthCtx, type AuthCtxValue } from "@/context/auth-store";
import { CampoProvider } from "@/context/CampoProvider";
import { FONT_IMPORT_URL, FONT_SANS, T } from "@/design/tokens";
import "../index.css";

const soloLectura = new URLSearchParams(window.location.search).has("lectura");

const sesion: AuthCtxValue = {
  usuario: {
    id: "prueba",
    nombre: "Usuario de prueba",
    email: "prueba@corpia.test",
    rol: soloLectura ? "auditor" : "admin",
    camposAsignados: [],
    debeCambiarPassword: false,
  },
  cargando: false,
  servicioCaido: false,
  reintentarSesion: () => {},
  expirada: false,
  entrar: async () => {},
  salir: async () => {},
  cambiarPassword: async () => {},
  puedeEditar: () => !soloLectura,
};

// La administración de usuarios no tiene datos ficticios (siempre va al
// backend): acá se le ponen unos inventados para poder ver la pantalla.
const USUARIOS: UsuarioAdmin[] = [
  { id: "u1", nombre: "Usuario de prueba", email: "prueba@corpia.test", rol: "admin", camposAsignados: [], debeCambiarPassword: false, activo: true, bloqueado: false, ultimoAcceso: "2026-10-09T08:12:00Z", creadoEn: "2026-08-01T12:00:00Z" },
  { id: "u2", nombre: "Encargada de riego", email: "encargada.riego@corpia.test", rol: "admin_campo", camposAsignados: ["la-redonda"], debeCambiarPassword: false, activo: true, bloqueado: false, ultimoAcceso: "2026-10-08T17:40:00Z", creadoEn: "2026-08-14T12:00:00Z" },
  { id: "u3", nombre: "Gerencia agrícola", email: "gerencia@corpia.test", rol: "general", camposAsignados: [], debeCambiarPassword: true, activo: true, bloqueado: false, ultimoAcceso: null, creadoEn: "2026-09-20T12:00:00Z" },
  { id: "u4", nombre: "Auditor externo", email: "auditor.externo@corpia.test", rol: "auditor", camposAsignados: [], debeCambiarPassword: false, activo: false, bloqueado: true, ultimoAcceso: "2026-09-02T10:05:00Z", creadoEn: "2026-08-20T12:00:00Z" },
];
const AUDITORIA: EntradaAuditoria[] = [
  { id: "a1", fecha: "2026-10-09T08:12:00Z", usuario: "prueba@corpia.test", accion: "login_ok", campo: null, detalle: null, ip: "127.0.0.1" },
  { id: "a2", fecha: "2026-10-08T17:41:00Z", usuario: "encargada.riego@corpia.test", accion: "plan_guardado", campo: "la-redonda", detalle: { lunes: "2026-10-05" }, ip: "127.0.0.1" },
  { id: "a3", fecha: "2026-10-08T09:03:00Z", usuario: "prueba@corpia.test", accion: "resumen_enviado", campo: "la-redonda", detalle: { destinatarios: 2 }, ip: "127.0.0.1" },
];
if (USE_MOCK) {
  Object.assign(usuariosApi, {
    listar: async () => USUARIOS,
    campos: async () => [{ id: "la-redonda", nombre: "La Redonda" }],
    auditoria: async () => AUDITORIA,
    crear: async (i: { email: string }) => ({ ...USUARIOS[1], email: i.email, correoEnviado: false, horasEnlace: 72, enlaceInvitacion: "https://riego.ejemplo.cl/?restablecer=Zm9vYmFyLXRva2VuLWRlLXBydWViYQ" }),
    editar: async () => USUARIOS[1],
    restablecerPassword: async () => ({ ...USUARIOS[1], correoEnviado: true, horasEnlace: 72 }),
    probarCorreo: async () => ({ enviado: true, smtpConfigurado: true }),
    desactivar: async () => USUARIOS[3],
  });
}

function Banco() {
  // Contra el backend real este banco escribiría planes de verdad con un
  // usuario inventado: no se monta.
  if (!USE_MOCK) {
    return (
      <p style={{ padding: 40, fontFamily: FONT_SANS, color: T.alert }}>
        El banco de pruebas solo corre con datos ficticios. Levántalo con{" "}
        <code>npm run dev -- --mode prueba --port 5199</code>.
      </p>
    );
  }
  return (
    <AuthCtx.Provider value={sesion}>
      <CampoProvider>
        <Layout />
      </CampoProvider>
    </AuthCtx.Provider>
  );
}

const el = document.getElementById("root");
if (!el) throw new Error('Falta <div id="root"> en prueba.html');

createRoot(el).render(
  <StrictMode>
    <div style={{ background: T.bg, minHeight: "100vh", fontFamily: FONT_SANS }}>
      <link rel="stylesheet" href={FONT_IMPORT_URL} />
      <Banco />
    </div>
  </StrictMode>,
);
