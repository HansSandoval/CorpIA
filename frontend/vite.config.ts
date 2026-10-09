import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
    },
  },
  server: {
    port: 5173,
  },
  // `npm run demo`: versión compilada + backend detrás de `/api` en la misma
  // dirección, para compartirla con un túnel (cloudflared) sin abrir el 3000.
  preview: {
    port: 4173,
    strictPort: true,
    allowedHosts: [".trycloudflare.com"],
    proxy: {
      "/api": { target: "http://localhost:3000", rewrite: (p) => p.replace(/^\/api/, "") },
    },
  },
  build: {
    rollupOptions: {
      output: {
        // recharts + d3 pesan; van en su propio chunk para no inflar el principal.
        manualChunks: { charts: ["recharts"] },
      },
    },
  },
});
