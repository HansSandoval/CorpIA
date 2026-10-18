/**
 * Sesión del usuario. Al cargar pregunta `/auth/me` (la cookie httpOnly la
 * manda el navegador solo); un 401 en cualquier llamada (`EVENTO_SESION_EXPIRADA`)
 * devuelve al login.
 */
import { useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { ApiError, EVENTO_SESION_EXPIRADA } from "@/api/client";
import { authApi } from "@/api/auth";
import type { UsuarioPublico } from "@/api";
import { AuthCtx, type AuthCtxValue } from "./auth-store";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<UsuarioPublico | null>(null);
  const [cargando, setCargando] = useState(true);
  const [servicioCaido, setServicioCaido] = useState(false);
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
    const expirar = () => setUsuario(null);
    window.addEventListener(EVENTO_SESION_EXPIRADA, expirar);
    return () => {
      vivo = false;
      window.removeEventListener(EVENTO_SESION_EXPIRADA, expirar);
    };
  }, [intento]);

  const entrar = useCallback(async (email: string, password: string) => {
    const r = await authApi.login(email, password);
    setUsuario(r.usuario);
  }, []);

  const salir = useCallback(async () => {
    try {
      await authApi.logout();
    } finally {
      setUsuario(null);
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
    () => ({ usuario, cargando, servicioCaido, reintentarSesion, entrar, salir, cambiarPassword, puedeEditar }),
    [usuario, cargando, servicioCaido, reintentarSesion, entrar, salir, cambiarPassword, puedeEditar],
  );
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function useAuth(): AuthCtxValue {
  const ctx = useContext(AuthCtx);
  if (!ctx) throw new Error("useAuth fuera de <AuthProvider>");
  return ctx;
}
