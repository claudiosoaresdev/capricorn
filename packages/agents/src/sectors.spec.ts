import { describe, expect, it } from 'vitest'

import { HIRING_SECTORS, SECTOR_LABELS } from './sectors'

describe('sectors', () => {
  it('labels every sector in pt-BR', () => {
    expect(SECTOR_LABELS).toEqual({
      technology: 'Tecnologia',
      marketing: 'Marketing',
      finance: 'Financeiro',
      hr: 'RH',
      product: 'Produto',
      board: 'Diretoria',
    })
  })

  it('hires in every sector but the board, in order', () => {
    expect(HIRING_SECTORS).toEqual([
      'technology',
      'marketing',
      'finance',
      'hr',
      'product',
    ])
  })
})
