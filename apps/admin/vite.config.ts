/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Админка раздаётся по /admin/ того же домена, что и Mini App: внутри Telegram она входит
// по initData, в браузере — через Telegram Login Widget (ADM-01, ADM-02).
export default defineConfig({
  base: '/admin/',
  plugins: [react()],
  server: {
    port: 5174,
    proxy: { '/api': process.env.VITE_DEV_API ?? 'http://localhost:3000' },
  },
  build: { target: 'es2020', sourcemap: 'hidden' },
  test: {
    environment: 'jsdom',
    setupFiles: ['test/setup.ts'],
    include: ['test/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      include: ['src/**'],
      exclude: ['src/main.tsx'],
      // Нижняя граница текущего покрытия: не даёт ему тихо снижаться.
      thresholds: { lines: 60, functions: 60, branches: 75, statements: 60 },
    },
  },
});
