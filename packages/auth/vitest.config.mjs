import base from '@capricorn/vitest-config/node'
import { mergeConfig } from 'vitest/config'

export default mergeConfig(base, {
  test: {
    coverage: {
      // tipos puros, portas, fakes e barrels não entram na cobertura
      exclude: [
        'src/application/ports/**',
        'src/testing/**',
        'src/domain/entities.ts',
        'src/index.ts',
        'src/node.ts',
        'src/testing.ts',
      ],
      thresholds: {
        lines: 100,
        functions: 100,
        statements: 100,
        branches: 100,
      },
    },
  },
})
