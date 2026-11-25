import react from '@capricorn/vitest-config/react'
import { mergeConfig } from 'vitest/config'

export default mergeConfig(react, {
  test: {
    // soma ao setup do @capricorn/vitest-config/react (cleanup)
    setupFiles: ['./vitest.setup.ts'],
    server: {
      deps: {
        // next-intl e next-auth (ESM) importam 'next/server' sem extensão;
        // o Vite resolve
        inline: ['next-intl', 'next-auth'],
      },
    },
  },
})
