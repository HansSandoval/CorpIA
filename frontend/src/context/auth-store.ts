import { createContext } from "react";
import type { UsuarioPublico } from "@/api";

export interface AuthCtxValue {
  usuario: UsuarioPublico | null;
  cargando: boolean;
  /** El servidor no respondió al comprobar la sesión (caído o sin red): no es lo mismo que «no hay sesión». */
  servicioCaido: boolean;
  reintentarSesion: () => void;
  entrar: (email: string, password: string) => Promise<void>;
  salir: () => Promise<void>;
  cambiarPassword: (actual: string, nueva: string) => Promise<void>;
  /** ¿Puede modificar datos de este campo? Misma regla que `CampoAccessGuard` en el backend. */
  puedeEditar: (campoId: string) => boolean;
}

/** En su propio módulo (sin componentes) para que Fast Refresh no lo recree. */
export const AuthCtx = createContext<AuthCtxValue | null>(null);
