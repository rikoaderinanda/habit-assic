import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

const api = process.env.API_URL ?? "http://localhost:5080";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Tailwind runs as a Vite plugin; don't search parent folders for a PostCSS config.
  css: { postcss: {} },
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  server: {
    // Port 3000 keeps the Google OAuth redirect URI already registered for local development
    // (http://localhost:3000/api/auth/callback/google). The Host header is kept, so the API builds
    // that same redirect URI.
    port: 3000,
    strictPort: true,
    proxy: { "/api": { target: api, changeOrigin: false } },
  },
  build: {
    // Served by the ASP.NET Core app (single origin: no CORS, SameSite=Lax session cookie).
    outDir: "../backend/src/HabitAssic.Api/wwwroot",
    emptyOutDir: true,
    target: "es2022",
  },
  test: { environment: "node", include: ["src/**/*.test.ts"] },
});
