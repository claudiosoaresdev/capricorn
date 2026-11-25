import { describe, expect, it } from 'vitest'

import {
  featureStatuses,
  featureStatusOrder,
  resolveFeatureStatus,
} from './feature-statuses.ts'
import { lightColors } from './tokens.ts'

describe('status de funcionalidade', () => {
  it('tem os sete status na ordem do ciclo de vida', () => {
    expect(featureStatusOrder).toEqual([
      'ideia',
      'planejada',
      'em-construcao',
      'em-revisao',
      'no-ar',
      'desatualizada',
      'descontinuada',
    ])
    expect(Object.keys(featureStatuses)).toHaveLength(7)
  })

  it('todo status tem palavra e só usa cores que existem', () => {
    for (const status of Object.values(featureStatuses)) {
      expect(status.label.length).toBeGreaterThan(0)
      expect(lightColors).toHaveProperty(status.icon)
      expect(lightColors).toHaveProperty(status.text)
    }
  })

  it('só Descontinuada risca o nome', () => {
    const struck = featureStatusOrder.filter((id) => featureStatuses[id].strike)
    expect(struck).toEqual(['descontinuada'])
  })
})

describe('resolveFeatureStatus', () => {
  it('No ar com commits depois da verificação vira Desatualizada', () => {
    expect(resolveFeatureStatus('no-ar', 3)).toBe('desatualizada')
  })

  it('No ar sem commits novos continua No ar', () => {
    expect(resolveFeatureStatus('no-ar', 0)).toBe('no-ar')
  })

  it('não mexe em status que ainda não foi ao ar', () => {
    expect(resolveFeatureStatus('em-construcao', 5)).toBe('em-construcao')
    expect(resolveFeatureStatus('descontinuada', 5)).toBe('descontinuada')
  })

  it('Desatualizada volta a No ar quando alguém verifica de novo', () => {
    expect(resolveFeatureStatus('desatualizada', 0)).toBe('no-ar')
  })

  it('recusa contagem negativa ou quebrada', () => {
    expect(() => resolveFeatureStatus('no-ar', -1)).toThrow(RangeError)
    expect(() => resolveFeatureStatus('no-ar', 1.5)).toThrow(RangeError)
  })
})
