import type { MfaChallengeResult, TokenPair } from '../domain/entities.ts'

/** Para specs: garante que o login entregou tokens (e não um desafio de duas etapas). */
export function expectTokenPair(
  result: TokenPair | MfaChallengeResult,
): TokenPair {
  if ('mfaRequired' in result) {
    throw new Error('Esperava um TokenPair, veio um desafio de duas etapas.')
  }
  return result
}
