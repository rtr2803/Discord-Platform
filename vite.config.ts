import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from '@tailwindcss/vite';
import { previewApi } from './dev/plugin';
export default defineConfig({
  plugins: [react(), tailwind(), previewApi()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    allowedHosts: true,
    fs: {
      deny: [
        '.env',
        '.env.*',
        '**/.dev.vars*',
        '**/.arena/**',
        '**/.wrangler/**',
        '**/.git/**',
        '**/*.{crt,pem}',
      ],
    },
  },
  build: {
    manifest: true,
    rollupOptions: { input: { main: 'index.html', device: 'device.html' } },
  },
});
