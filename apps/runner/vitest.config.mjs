import base from '@capricorn/vitest-config/node'
import { mergeConfig } from 'vitest/config'

export default mergeConfig(base, {
  test: {
    coverage: {
      // portas são só tipos; main.ts é o ponto de entrada; testing/ são fakes
      exclude: [
        'src/adapters/inbound/cli/main.ts',
        'src/**/ports/**',
        'src/testing/**',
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
