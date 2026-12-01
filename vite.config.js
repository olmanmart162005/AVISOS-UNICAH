// Configuración de Vite (servidor de desarrollo y compilación)
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // Rutas relativas: el build funciona en Netlify o en cualquier carpeta
  base: './',
  server: { port: 5173, open: true },
  build: { chunkSizeWarningLimit: 1200 }
});
