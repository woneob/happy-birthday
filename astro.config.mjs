import { defineConfig } from 'astro/config';
import deviceLog from './scripts/device-log.mjs';

export default defineConfig({
  output: 'static',
  server: { host: true, port: 4322 },
  devToolbar: { enabled: false },
  vite: { plugins: [deviceLog()] },
});
