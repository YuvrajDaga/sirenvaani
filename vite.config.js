import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { handleApi } from './server/handler.js';

export default defineConfig(({ mode }) => {
  Object.assign(process.env, loadEnv(mode, process.cwd(), '')); // reads SARVAM_API_KEY from a local .env (never committed)
  return {
    plugins: [
      react(),
      {
        name: 'sirenvaani-api',
        configureServer(server) {
          server.middlewares.use((req, res, next) => (req.url.startsWith('/api/') ? handleApi(req, res) : next()));
        },
      },
    ],
    server: { port: 3000, host: true, watch: { usePolling: true, interval: 300 } }, // polling: avoids Windows 'EBUSY' watcher crashes
    test: { include: ['tests/**/*.test.js'] },
  };
});

