// Сборка окна приложения (app/) в dist/ui
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  root: path.resolve("app"),
  plugins: [react()],
  base: "/",
  build: { outDir: path.resolve("dist/ui"), emptyOutDir: true, chunkSizeWarningLimit: 4000 },
});
