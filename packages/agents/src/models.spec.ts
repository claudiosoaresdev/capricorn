import { describe, expect, it } from 'vitest'

import {
  AGENT_MODELS,
  cliAliasFor,
  defaultModelFor,
  isModelAllowed,
  modelsForRank,
} from './models'

describe('AGENT_MODELS', () => {
  it('lists the three Claude models with their minimum rank', () => {
    expect(AGENT_MODELS.map((m) => [m.id, m.cliAlias, m.minRank])).toEqual([
      ['haiku-5.5', 'haiku', 'recruit'],
      ['sonnet-5.5', 'sonnet', 'operator'],
      ['opus-5.5', 'opus', 'elite'],
    ])
  })
})

describe('modelsForRank', () => {
  it('shows every model, locking the ones above the rank', () => {
    expect(modelsForRank('recruit').map((m) => [m.id, m.locked])).toEqual([
      ['haiku-5.5', false],
      ['sonnet-5.5', true],
      ['opus-5.5', true],
    ])
    expect(modelsForRank('legend').every((m) => !m.locked)).toBe(true)
  })
})

describe('defaultModelFor', () => {
  it('is the strongest unlocked model', () => {
    expect(defaultModelFor('recruit')).toBe('haiku-5.5')
    expect(defaultModelFor('operator')).toBe('sonnet-5.5')
    expect(defaultModelFor('specialist')).toBe('sonnet-5.5')
    expect(defaultModelFor('elite')).toBe('opus-5.5')
    expect(defaultModelFor('legend')).toBe('opus-5.5')
  })
})

describe('isModelAllowed', () => {
  it('checks the rank against the model minimum', () => {
    expect(isModelAllowed('opus-5.5', 'specialist')).toBe(false)
    expect(isModelAllowed('opus-5.5', 'elite')).toBe(true)
    expect(isModelAllowed('haiku-5.5', 'recruit')).toBe(true)
  })

  it('refuses an unknown model', () => {
    expect(isModelAllowed('nope', 'legend')).toBe(false)
  })
})

describe('cliAliasFor', () => {
  it('maps a model id to its CLI alias', () => {
    expect(cliAliasFor('sonnet-5.5')).toBe('sonnet')
  })

  it('throws for an unknown model', () => {
    expect(() => cliAliasFor('nope')).toThrow('nope')
  })
})
