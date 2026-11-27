import base from '@capricorn/vitest-config/node'
import { mergeConfig } from 'vitest/config'

export default mergeConfig(base, {
  test: {
    coverage: {
      // reexports não entram na cobertura
      exclude: ['src/index.ts'],
      thresholds: {
        lines: 100,
        functions: 100,
        statements: 100,
        branches: 100,
      },
    },
  },
})
