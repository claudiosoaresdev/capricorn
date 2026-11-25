import base from '@capricorn/vitest-config/node'
import { mergeConfig } from 'vitest/config'

export default mergeConfig(base, {
  test: {
    // migra o capricorn_test do zero uma vez antes de todos os specs
    globalSetup: ['src/testing/global-setup.ts'],
    // os specs de integração dividem o mesmo banco e limpam as tabelas no beforeEach
    fileParallelism: false,
    // TRUNCATE + seed no Postgres passam de 10 s com o turbo inteiro rodando em paralelo
    hookTimeout: 30_000,
    testTimeout: 30_000,
    coverage: {
      // cliente gerado pelo Prisma, apoio de teste e barrel não entram na cobertura
      exclude: ['src/generated/**', 'src/testing/**', 'src/index.ts'],
      thresholds: {
        lines: 100,
        functions: 100,
        statements: 100,
        branches: 100,
      },
    },
  },
})
