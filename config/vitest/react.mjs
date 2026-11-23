import react from '@vitejs/plugin-react'
import { defineConfig, mergeConfig } from 'vitest/config'

import base from './base.mjs'

/** Para apps React/Next: DOM via jsdom e cleanup do Testing Library. */
export default mergeConfig(
  base,
  defineConfig({
    plugins: [react()],
    test: {
      environment: 'jsdom',
      setupFiles: [new URL('./setup-react.mjs', import.meta.url).pathname],
    },
  }),
)
