import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5174,
    fs: { allow: ['..'] }, // the shared counting / estimate code lives in ../shared
    proxy: { '/api': 'http://localhost:4100' },
  },
  build: { chunkSizeWarningLimit: 1600 },
});
