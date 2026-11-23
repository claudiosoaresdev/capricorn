import { defineConfig } from 'vitest/config'

/** Base comum: testes unitários `*.spec.ts(x)` colocados junto do código. */
export default defineConfig({
  // resolve aliases do tsconfig (ex.: @/*) — nativo no Vite 8
  resolve: { tsconfigPaths: true },
  test: {
    include: ['src/**/*.spec.{ts,tsx}'],
    // vi, describe, it e expect sempre importados de 'vitest' — sem globals
    globals: false,
    restoreMocks: true,
    // turbo roda os pacotes em paralelo; processos de vídeo passam dos 5 s padrão
    testTimeout: 20_000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/*.spec.{ts,tsx}'],
      reporter: ['text', 'html', 'lcov'],
      reportsDirectory: 'coverage',
    },
  },
})
