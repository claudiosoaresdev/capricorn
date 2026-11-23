import { defineConfig, mergeConfig } from 'vitest/config'

import base from './base.mjs'

/** Para backends e pacotes que rodam em Node. */
export default mergeConfig(
  base,
  defineConfig({
    test: {
      environment: 'node',
    },
  }),
)
