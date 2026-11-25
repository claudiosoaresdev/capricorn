import { z } from 'zod'

export type NodeEnv = 'development' | 'test' | 'production'

export const nodeEnv = z
  .enum(['development', 'test', 'production'])
  .default('development')
