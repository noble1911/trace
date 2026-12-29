import { fileURLToPath, URL } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// The phone app's screens. They live in ../src/mobile, beside the desktop's, so they use
// its components, styles and types and get the same typecheck, lint and tests.
export default defineConfig({
  root: here("."),
  plugins: [react()],
  resolve: { alias: { "@": here("../src") } },
  clearScreen: false,
  server: { port: 1430, strictPort: true, fs: { allow: [here("..")] } },
  build: { outDir: here("./dist"), emptyOutDir: true },
});
