import { describe, expect, it } from 'vitest'

import { agentIconFor, agentIcons } from '@capricorn/design-tokens'

import { agentFaceFileSrc, agentFaceSrc, assetUrl } from './agent-faces'

describe('agentFaceSrc', () => {
  it('rosto sorteado pelo id do agente (agentIconFor)', () => {
    const { file } = agentIconFor('capri-id')
    expect(agentFaceSrc('capri-id')).toContain(file)
  })

  it('tem os 32 rostos', () => {
    for (const { file } of agentIcons) {
      const id = Array.from({ length: 4000 }, (_, i) => `a${i}`).find(
        (candidate) => agentIconFor(candidate).file === file,
      )
      expect(id, file).toBeDefined()
      expect(agentFaceSrc(id as string)).toContain(file)
    }
  })
})

describe('assetUrl', () => {
  it('aceita a URL (Vite) ou o objeto da imagem estática (Next)', () => {
    expect(assetUrl('/a.svg')).toBe('/a.svg')
    expect(assetUrl({ src: '/_next/a.svg', width: 96, height: 96 })).toBe(
      '/_next/a.svg',
    )
  })
})

describe('agentFaceFileSrc', () => {
  it('rosto gravado: face e esquema', () => {
    expect(agentFaceFileSrc(7, 'b')).toContain('agente-07-b.svg')
    expect(agentFaceFileSrc(16, 'a')).toContain('agente-16-a.svg')
  })
})
