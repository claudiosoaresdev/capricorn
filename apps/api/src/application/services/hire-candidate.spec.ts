import { describe, expect, it } from 'vitest'

import { findCatalogRole, reportSample } from '@capricorn/agents'

import { drawHireCandidate } from './hire-candidate.js'

const qa = findCatalogRole('technology.qa')!

describe('drawHireCandidate', () => {
  it('sorteia nome livre, rosto, personalidade e o modelo do recruta', () => {
    const candidate = drawHireCandidate(new Set(['iara']), () => 0, qa)

    expect(candidate).toEqual({
      name: expect.any(String),
      iconFace: 1,
      iconScheme: 'a',
      personality: expect.objectContaining({ tone: 'direct' }),
      reportSample: reportSample(candidate.personality, qa),
      modelId: 'haiku-5.5',
    })
    expect(candidate.name).not.toBe('Iara')
    expect(candidate.name).not.toBe('')
  })
})
