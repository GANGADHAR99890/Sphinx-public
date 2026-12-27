import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

// The Axum API has no CORS layer, so the dev server proxies API calls to it.
// The browser only talks to http://localhost:5173 (same origin).
const API_TARGET = loadEnv("development", ".", "SPHINX_").SPHINX_API ?? "http://127.0.0.1:8000";

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      "/api": { target: API_TARGET, changeOrigin: true },
      "/health": { target: API_TARGET, changeOrigin: true },
      "/questions": { target: API_TARGET, changeOrigin: true },
    },
  },
  preview: {
    port: 4173,
    proxy: {
      "/api": { target: API_TARGET, changeOrigin: true },
      "/health": { target: API_TARGET, changeOrigin: true },
      "/questions": { target: API_TARGET, changeOrigin: true },
    },
  },
});
