import { describe, expect, it } from 'vitest'

import type { MemoryProfile } from '@capricorn/agents'

import {
  createUpdateProfileTool,
  PROFILE_UPDATED,
} from './update-profile.tool.js'

const recording = () => {
  const profiles: MemoryProfile[] = []
  return { profiles, onProfile: (p: MemoryProfile) => profiles.push(p) }
}

describe('createUpdateProfileTool', () => {
  it('is the update_profile tool with the memory profile as zod object input', () => {
    const tool = createUpdateProfileTool(() => {})
    expect(tool.description).toContain('perfil')
    expect(Object.keys(tool.inputSchema.shape)).toEqual([
      'company',
      'people',
      'work',
    ])
  })

  it('update_profile emits the parsed profile and answers it was updated', async () => {
    const { profiles, onProfile } = recording()
    const output = await createUpdateProfileTool(onProfile).execute({
      company: [' Vende cursos online '],
      people: ['Ana prefere respostas curtas'],
      work: [],
    })
    expect(output).toBe('Perfil atualizado.')
    expect(PROFILE_UPDATED).toBe('Perfil atualizado.')
    expect(profiles).toEqual([
      {
        company: ['Vende cursos online'],
        people: ['Ana prefere respostas curtas'],
        work: [],
      },
    ])
  })

  it('invalid input returns the validation error as text, without throwing nor emitting', async () => {
    const { profiles, onProfile } = recording()
    const output = await createUpdateProfileTool(onProfile).execute({
      company: Array.from({ length: 21 }, (_, i) => `item ${i}`),
      people: [],
      work: ['  '],
    } as MemoryProfile)
    expect(output).toMatch(/^Perfil não atualizado: /)
    expect(output).toContain('company')
    expect(output).toContain('work')
    expect(profiles).toEqual([])
  })
})
