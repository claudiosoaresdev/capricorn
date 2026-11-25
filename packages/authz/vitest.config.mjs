import base from '@capricorn/vitest-config/node'
import { mergeConfig } from 'vitest/config'

export default mergeConfig(base, {
  test: {
    coverage: {
      // tipos puros e testes não entram na cobertura
      exclude: ['src/types.ts'],
      thresholds: {
        lines: 100,
        functions: 100,
        statements: 100,
        branches: 100,
      },
    },
  },
})
