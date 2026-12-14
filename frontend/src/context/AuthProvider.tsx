/**
 * Sesión del usuario. Al cargar pregunta `/auth/me` (la cookie httpOnly la
 * manda el navegador solo). Un 401 en cualquier llamada (`EVENTO_SESION_EXPIRADA`) con la app
 * abierta marca la sesión como vencida SIN quitar al usuario: lo que estaba editando sigue en
 * pantalla, detrás del ingreso. Si vuelve a entrar la misma persona se avisa con
 * `EVENTO_SESION_RESTAURADA` para guardar lo pendiente; si entra otra, la app parte de cero.
 */
import { useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ApiError, EVENTO_SESION_EXPIRADA, EVENTO_SESION_RESTAURADA, marcarSesionVencida } from "@/api/client";
import { flushSync } from "react-dom";
import { authApi } from "@/api/auth";
import type { UsuarioPublico } from "@/api";
import { AuthCtx, type AuthCtxValue } from "./auth-store";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<UsuarioPublico | null>(null);
  const [cargando, setCargando] = useState(true);
  const [servicioCaido, setServicioCaido] = useState(false);
  const [expirada, setExpirada] = useState(false);
  const usuarioRef = useRef(usuario);
  usuarioRef.current = usuario;
  const [intento, setIntento] = useState(0);
  const reintentarSesion = useCallback(() => {
    setCargando(true);
    setIntento((i) => i + 1);
  }, []);

  useEffect(() => {
    let vivo = true;
    authApi
      .me()
      .then((u) => {
        if (!vivo) return;
        setServicioCaido(false);
        setUsuario(u);
      })
      .catch((e: unknown) => {
        if (!vivo) return;
        // 401 = no hay sesión (pantalla de ingreso). Cualquier otra cosa (503 con la base caída, sin red) = servicio caído:
        // mostrar el ingreso sería engañoso, porque la sesión sigue siendo válida.
        if (e instanceof ApiError && e.status === 401) return;
        console.error(e);
        setServicioCaido(true);
      })
      .finally(() => vivo && setCargando(false));
    const expirar = () => {
      if (!usuarioRef.current) return; // sin nadie adentro es el ingreso normal
      marcarSesionVencida(true);
      setExpirada(true);
    };
    window.addEventListener(EVENTO_SESION_EXPIRADA, expirar);
    return () => {
      vivo = false;
      window.removeEventListener(EVENTO_SESION_EXPIRADA, expirar);
    };
  }, [intento]);

  const recibir = useCallback((u: UsuarioPublico) => {
    const antes = usuarioRef.current;
    // Entró otra persona: lo de la anterior se desmonta antes de abrir el paso al servidor.
    if (antes && antes.id !== u.id) flushSync(() => setUsuario(null));
    marcarSesionVencida(false);
    setUsuario(u);
    setExpirada(false);
    if (antes?.id === u.id) window.dispatchEvent(new Event(EVENTO_SESION_RESTAURADA));
  }, []);

  const entrar = useCallback(async (email: string, password: string) => recibir((await authApi.login(email, password)).usuario), [recibir]);

  // Si se volvió a entrar desde otra pestaña, esta se entera al mirarla.
  useEffect(() => {
    if (!expirada) return;
    const mirar = () => {
      if (document.visibilityState === "visible") authApi.me().then(recibir, () => undefined);
    };
    document.addEventListener("visibilitychange", mirar);
    window.addEventListener("focus", mirar);
    return () => {
      document.removeEventListener("visibilitychange", mirar);
      window.removeEventListener("focus", mirar);
    };
  }, [expirada, recibir]);

  const salir = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      setUsuario(null);
      setExpirada(false);
    }
  }, []);

  const cambiarPassword = useCallback(async (actual: string, nueva: string) => {
    const r = await authApi.cambiarPassword(actual, nueva);
    setUsuario(r.usuario);
  }, []);

  const puedeEditar = useCallback(
    (campoId: string) => {
      if (!usuario) return false;
      if (usuario.rol === "admin" || usuario.rol === "general") return true;
      if (usuario.rol === "admin_campo") return usuario.camposAsignados.includes(campoId);
      return false;
    },
    [usuario],
  );

  const value = useMemo<AuthCtxValue>(
    () => ({ usuario, cargando, servicioCaido, reintentarSesion, expirada, entrar, salir, cambiarPassword, puedeEditar }),
    [usuario, cargando, servicioCaido, reintentarSesion, expirada, entrar, salir, cambiarPassword, puedeEditar],
  );
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function useAuth(): AuthCtxValue {
  const ctx = useContext(AuthCtx);
  if (!ctx) throw new Error("useAuth fuera de <AuthProvider>");
  return ctx;
}
