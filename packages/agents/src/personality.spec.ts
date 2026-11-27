import { describe, expect, it } from 'vitest'

import {
  AXIS_LABELS,
  drawAgentIcon,
  drawPersonality,
  type Personality,
  PERSONALITY_LABELS,
  personalityBlurb,
  personalitySchema,
  reportSample,
} from './personality'
import { findCatalogRole } from './roles'

const base: Personality = {
  tone: 'warm',
  pace: 'concise',
  stance: 'cautious',
  reporting: 'bullets',
  blurb: '',
}

describe('labels', () => {
  it('has pt-BR labels for every axis value and axis', () => {
    expect(PERSONALITY_LABELS).toEqual({
      direct: 'direto',
      warm: 'caloroso',
      formal: 'formal',
      humorous: 'bem-humorado',
      concise: 'conciso',
      detailed: 'detalhista',
      cautious: 'cauteloso',
      bold: 'ousado',
      bullets: 'bullet points',
      narrative: 'narrativa',
    })
    expect(AXIS_LABELS).toEqual({
      tone: 'Tom',
      pace: 'Ritmo',
      stance: 'Postura',
      reporting: 'Jeito de reportar',
    })
  })
})

describe('drawAgentIcon', () => {
  it('draws a face from 1 to 16 and a scheme', () => {
    expect(drawAgentIcon(() => 0)).toEqual({ face: 1, scheme: 'a' })
    expect(drawAgentIcon(() => 0.999)).toEqual({ face: 16, scheme: 'b' })
  })
})

describe('personalityBlurb', () => {
  it('is deterministic and changes with tone', () => {
    const a = personalityBlurb(base)
    expect(personalityBlurb(base)).toBe(a)
    expect(personalityBlurb({ ...base, tone: 'formal' })).not.toBe(a)
  })

  it('is a pt-BR sentence in typographic quotes that fits the schema', () => {
    for (const tone of ['direct', 'warm', 'formal', 'humorous'] as const)
      for (const pace of ['concise', 'detailed'] as const)
        for (const stance of ['cautious', 'bold'] as const)
          for (const reporting of ['bullets', 'narrative'] as const) {
            const blurb = personalityBlurb({ tone, pace, stance, reporting })
            expect(blurb.startsWith('“')).toBe(true)
            expect(blurb.endsWith('.”')).toBe(true)
            expect(blurb.length).toBeLessThanOrEqual(160)
          }
  })
})

describe('drawPersonality', () => {
  it('draws each axis with the injected random and fills the blurb', () => {
    const low = drawPersonality(() => 0)
    expect(low).toMatchObject({
      tone: 'direct',
      pace: 'concise',
      stance: 'cautious',
      reporting: 'bullets',
    })
    expect(low.blurb).toBe(personalityBlurb(low))
    const high = drawPersonality(() => 0.999)
    expect(high).toMatchObject({
      tone: 'humorous',
      pace: 'detailed',
      stance: 'bold',
      reporting: 'narrative',
    })
    expect(personalitySchema.safeParse(high).success).toBe(true)
  })
})

describe('personalitySchema', () => {
  it('requires a blurb of 1 to 160 characters and valid axes', () => {
    const ok = { ...base, blurb: 'x' }
    expect(personalitySchema.safeParse(ok).success).toBe(true)
    expect(personalitySchema.safeParse({ ...ok, blurb: '' }).success).toBe(
      false,
    )
    expect(
      personalitySchema.safeParse({ ...ok, blurb: 'x'.repeat(161) }).success,
    ).toBe(false)
    expect(
      personalitySchema.safeParse({ ...ok, blurb: 'x'.repeat(160) }).success,
    ).toBe(true)
    expect(personalitySchema.safeParse({ ...ok, tone: 'rude' }).success).toBe(
      false,
    )
  })
})

describe('reportSample', () => {
  const role = findCatalogRole('marketing.campaign-strategist')!

  it('uses bullets only for bullets', () => {
    const bullets = reportSample({ ...base, reporting: 'bullets' }, role)
    const narrative = reportSample({ ...base, reporting: 'narrative' }, role)
    expect(bullets.split('\n').every((l) => l.startsWith('• '))).toBe(true)
    expect(bullets.split('\n').length).toBeGreaterThan(1)
    expect(narrative).not.toContain('•')
    expect(narrative).not.toContain('\n')
  })

  it('mentions the role work and varies with tone and stance', () => {
    const a = reportSample(base, role)
    expect(a).toContain(role.responsibilities[0]!.toLowerCase())
    expect(reportSample({ ...base, tone: 'formal' }, role)).not.toBe(a)
    expect(reportSample({ ...base, stance: 'bold' }, role)).not.toBe(a)
    expect(
      reportSample({ ...base, reporting: 'narrative', tone: 'humorous' }, role),
    ).toContain(role.responsibilities[0]!.toLowerCase())
  })
})
