import { describe, expect, it } from 'vitest'

import { formatSecret, recoveryCodesText } from './recovery-codes'

describe('recovery codes', () => {
  it('texto do .txt: título, um código por linha e o aviso', () => {
    expect(
      recoveryCodesText(['k7qm-2x9d', 'p3ra-8vn4'], {
        title: 'Capricorn · códigos',
        note: 'Cada um vale uma vez.',
      }),
    ).toBe(
      'Capricorn · códigos\n\nk7qm-2x9d\np3ra-8vn4\n\nCada um vale uma vez.\n',
    )
  })

  it('chave em grupos de 4 para digitar', () => {
    expect(formatSecret('JBSWY3DPEHPK3PXP')).toBe('JBSW Y3DP EHPK 3PXP')
    expect(formatSecret('ABCDEF')).toBe('ABCD EF')
  })
})
