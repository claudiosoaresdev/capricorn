import react from '@capricorn/vitest-config/react'
import { mergeConfig } from 'vitest/config'

export default mergeConfig(react, {
  test: {
    server: {
      deps: {
        // next-intl (ESM) importa 'next/server' sem extensão; o Vite resolve
        inline: ['next-intl'],
      },
    },
  },
})
