import { describe, expect, it } from 'vitest'

import { EMPTY_PROFILE, memoryProfileSchema } from './memory.ts'

describe('memoryProfileSchema', () => {
  it('accepts the empty profile and trims items', () => {
    expect(memoryProfileSchema.parse(EMPTY_PROFILE)).toEqual({
      company: [],
      people: [],
      work: [],
    })
    expect(
      memoryProfileSchema.parse({
        company: ['  Vende café  '],
        people: ['Ana prefere resumo'],
        work: ['Revisar o checkout'],
      }).company,
    ).toEqual(['Vende café'])
  })

  it('accepts 20 items of 200 chars', () => {
    const list = Array.from({ length: 20 }, () => 'a'.repeat(200))
    expect(
      memoryProfileSchema.safeParse({ company: list, people: list, work: list })
        .success,
    ).toBe(true)
  })

  it('rejects 21 items and items over 200 chars', () => {
    const tooMany = Array.from({ length: 21 }, (_, i) => `item ${i}`)
    expect(
      memoryProfileSchema.safeParse({ ...EMPTY_PROFILE, work: tooMany })
        .success,
    ).toBe(false)
    expect(
      memoryProfileSchema.safeParse({
        ...EMPTY_PROFILE,
        people: ['a'.repeat(201)],
      }).success,
    ).toBe(false)
  })

  it('rejects blank items and missing lists', () => {
    expect(
      memoryProfileSchema.safeParse({ ...EMPTY_PROFILE, company: ['   '] })
        .success,
    ).toBe(false)
    expect(
      memoryProfileSchema.safeParse({ company: [], people: [] }).success,
    ).toBe(false)
  })
})
