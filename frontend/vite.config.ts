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
    // Cuando exista el backend, descomentar para evitar CORS en desarrollo:
    // proxy: { "/api": { target: "http://localhost:3000", changeOrigin: true } },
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
