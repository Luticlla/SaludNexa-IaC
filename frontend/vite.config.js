import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Mismo origen que en AWS: CloudFront también quitará el prefijo /api, así no hace falta CORS.
const proxy = {
  "/api": {
    target: process.env.URL_API ?? "http://localhost:8000",
    changeOrigin: true,
    rewrite: (ruta) => ruta.replace(/^\/api/, ""),
  },
};

export default defineConfig({
  plugins: [react()],
  // amazon-cognito-identity-js usa `global` de Node; en el navegador es globalThis.
  define: { global: "globalThis" },
  server: { port: 5173, proxy },
  preview: { port: 4173, proxy },
});
