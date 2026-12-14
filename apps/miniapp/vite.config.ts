/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// Mini App раздаётся с корня домена; API — на том же домене под /api (nginx), в dev — через прокси.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: { '/api': process.env.VITE_DEV_API ?? 'http://localhost:3000' },
  },
  build: {
    target: 'es2020',
    // Карты исходников — для Sentry; в index.html и бандле на них нет ссылок.
    sourcemap: 'hidden',
    // Тяжёлые редкие зависимости (react-markdown, графики) подключаются только из ленивых
    // экранов, поэтому Rollup сам выносит их из чанка первого экрана (бюджет FE-02).
    // manualChunks здесь не нужен: он затягивал общий код в чанк markdown и делал его preload.
  },
  test: {
    environment: 'jsdom',
    setupFiles: ['test/setup.ts'],
    include: ['test/**/*.test.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      include: ['src/**'],
      exclude: ['src/main.tsx'],
      // Нижняя граница текущего покрытия: не даёт ему тихо снижаться.
      thresholds: { lines: 55, functions: 60, branches: 75, statements: 55 },
    },
  },
});
