import type { PairingStatus } from './api/types'

/**
 * Conteúdo do QR (spec §7.4): `capricorn://pair?code=<code>&api=<url da API>`.
 * O celular lê e chama `POST <api>/auth/pairing/redeem` com o código.
 */
export function pairingQrPayload(code: string, apiUrl: string): string {
  const query = new URLSearchParams({ code, api: apiUrl })
  return `capricorn://pair?${query.toString()}`
}

export type PairingPhase = 'starting' | 'waiting' | 'paired' | 'expired'

/**
 * Fase da janela "Parear celular": pareado vence tudo; a API dizer
 * `expired` ou o relógio zerar encerram a espera.
 */
export function pairingPhase({
  hasPairing,
  status,
  secondsLeft,
}: {
  hasPairing: boolean
  status?: PairingStatus['status']
  secondsLeft: number
}): PairingPhase {
  if (!hasPairing) return 'starting'
  if (status === 'paired') return 'paired'
  if (status === 'expired' || secondsLeft <= 0) return 'expired'
  return 'waiting'
}
