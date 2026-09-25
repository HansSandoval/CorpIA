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

  useEffect(() => {
    let vivo = true;
    authApi
      .me()
      .then((u) => vivo && setUsuario(u))
      .catch((e: unknown) => {
        if (!(e instanceof ApiError) || e.status !== 401) console.error(e);
      })
      .finally(() => vivo && setCargando(false));
    const expirar = () => setUsuario(null);
    window.addEventListener(EVENTO_SESION_EXPIRADA, expirar);
    return () => {
      vivo = false;
      window.removeEventListener(EVENTO_SESION_EXPIRADA, expirar);
    };
  }, []);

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
    () => ({ usuario, cargando, entrar, salir, cambiarPassword, puedeEditar }),
    [usuario, cargando, entrar, salir, cambiarPassword, puedeEditar],
  );
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function useAuth(): AuthCtxValue {
  const ctx = useContext(AuthCtx);
  if (!ctx) throw new Error("useAuth fuera de <AuthProvider>");
  return ctx;
}
