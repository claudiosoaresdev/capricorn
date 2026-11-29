import { describe, expect, it } from 'vitest'

import { throwAll } from './round-errors.js'

describe('throwAll', () => {
  it('nothing to throw, one as is, several together', () => {
    const one = new Error('um')
    const two = new Error('dois')

    expect(() => throwAll([], 'falhas')).not.toThrow()
    expect(() => throwAll([one], 'falhas')).toThrow(one)
    try {
      throwAll([one, two], 'falhas')
      expect.unreachable()
    } catch (error) {
      expect(error).toBeInstanceOf(AggregateError)
      expect((error as AggregateError).message).toBe('falhas')
      expect((error as AggregateError).errors).toEqual([one, two])
    }
  })
})
