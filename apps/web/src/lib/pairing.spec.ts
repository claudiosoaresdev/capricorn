import { describe, expect, it } from 'vitest'

import { pairingPhase, pairingQrPayload } from './pairing'

describe('pairingQrPayload', () => {
  it('capricorn://pair com o código e a URL da API (codificados)', () => {
    expect(pairingQrPayload('abc_DEF-123', 'https://api.capricorn.app')).toBe(
      'capricorn://pair?code=abc_DEF-123&api=https%3A%2F%2Fapi.capricorn.app',
    )
  })
})

describe('pairingPhase', () => {
  it('sem pareamento ainda: começando', () => {
    expect(pairingPhase({ hasPairing: false, secondsLeft: 0 })).toBe('starting')
  })

  it('pendente enquanto há tempo', () => {
    expect(
      pairingPhase({ hasPairing: true, status: 'pending', secondsLeft: 30 }),
    ).toBe('waiting')
    expect(pairingPhase({ hasPairing: true, secondsLeft: 30 })).toBe('waiting')
  })

  it('pareado vence o relógio', () => {
    expect(
      pairingPhase({ hasPairing: true, status: 'paired', secondsLeft: 0 }),
    ).toBe('paired')
  })

  it('expira pela API ou pelo relógio', () => {
    expect(
      pairingPhase({ hasPairing: true, status: 'expired', secondsLeft: 50 }),
    ).toBe('expired')
    expect(
      pairingPhase({ hasPairing: true, status: 'pending', secondsLeft: 0 }),
    ).toBe('expired')
  })
})
