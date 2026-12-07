import { fileURLToPath } from 'node:url';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import helmet from 'helmet';

const frontend = fileURLToPath(new URL('./', import.meta.url));
const dependencies = fileURLToPath(new URL('../node_modules/', import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, frontend, 'VITE_');
  const apiOrigin = new URL(env.VITE_API_BASE_URL?.trim() || 'http://127.0.0.1:3001/api/v1').origin;
  return {
    root: frontend,
    envDir: frontend,
    plugins: [
      react(),
      tailwindcss(),
      {
        name: 'frontend-security-headers',
        configureServer(server) {
          server.middlewares.use(
            helmet({ contentSecurityPolicy: false, strictTransportSecurity: false }),
          );
        },
        configurePreviewServer(server) {
          server.middlewares.use(
            helmet({
              contentSecurityPolicy: {
                directives: {
                  'connect-src': ["'self'", apiOrigin],
                  'img-src': ["'self'", 'data:', 'blob:', apiOrigin, 'https://res.cloudinary.com'],
                  'style-src': ["'self'", "'unsafe-inline'"],
                  'upgrade-insecure-requests': null,
                },
              },
              strictTransportSecurity: false,
            }),
          );
        },
      },
    ],
    build: {
      outDir: 'dist',
      assetsDir: 'assets',
      emptyOutDir: true,
    },
    server: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
      fs: { allow: [frontend, dependencies] },
    },
    preview: {
      host: '127.0.0.1',
      port: 5173,
      strictPort: true,
    },
  };
});
