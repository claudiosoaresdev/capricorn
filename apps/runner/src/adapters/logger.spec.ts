import { describe, expect, it, vi } from 'vitest'

import { consoleLogger } from './logger.js'

describe('consoleLogger', () => {
  it('writes every level to stderr', () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    consoleLogger.info('a')
    consoleLogger.warn('b')
    consoleLogger.error('c')
    expect(error.mock.calls).toEqual([['a'], ['b'], ['c']])
  })
})
