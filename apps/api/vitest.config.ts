import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// SWC нужен для emitDecoratorMetadata (DI NestJS); esbuild его не поддерживает.
export default defineConfig({
  plugins: [swc.vite({ module: { type: 'es6' } })],
  test: {
    include: ['test/**/*.test.ts'],
    setupFiles: ['test/setup.ts'],
    // Интеграционные тесты используют одну тестовую БД — запускаем файлы последовательно.
    fileParallelism: false,
    testTimeout: 20000,
    hookTimeout: 60000,
    coverage: {
      provider: 'v8',
      include: ['src/**'],
      exclude: ['src/main.ts', 'src/worker.ts', 'src/scripts/**'],
      // Порог ТЗ 10 «Качество»: ≥ 80% для бизнес-логики (XP, streak, FSRS, initData, атрибуция).
      thresholds: {
        'src/domain/**': { lines: 90, functions: 90, branches: 80, statements: 90 },
        lines: 80,
        functions: 80,
        statements: 80,
        branches: 70,
      },
    },
  },
});
