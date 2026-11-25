import type { TwoFactor } from '../domain/entities.ts'
import { RECOVERY_CODES_COUNT } from '../domain/policies.ts'
import type { AuthDeps } from './ports/auth-deps.port.ts'

/** SHA-256 do código de recuperação já normalizado (sem espaços, minúsculo). */
export function digestRecoveryCode(deps: AuthDeps, code: string): string {
  return deps.digest.digest(code.trim().toLowerCase())
}

/** Gera 10 códigos novos, troca os da pessoa (guardando só os hashes) e devolve os códigos em claro. */
export async function issueRecoveryCodes(
  deps: AuthDeps,
  userId: string,
): Promise<string[]> {
  const codes = deps.recoveryCodeGenerator.generate(RECOVERY_CODES_COUNT)
  await deps.recoveryCodes.replaceAll(
    userId,
    codes.map((code) => digestRecoveryCode(deps, code)),
  )
  return codes
}

/**
 * Confere o código do app e gasta o passo dele: só aceita se `setLastUsedStep` gravar (atômico),
 * então o mesmo código não passa duas vezes, nem em duas requisições simultâneas.
 */
export async function acceptTotpCode(
  deps: AuthDeps,
  twoFactor: TwoFactor,
  code: string,
  now: Date,
): Promise<boolean> {
  const step = deps.totp.verify(
    deps.secretCipher.decrypt(twoFactor.secretEncrypted),
    code.trim(),
    now,
  )
  return (
    step !== null && deps.twoFactors.setLastUsedStep(twoFactor.userId, step)
  )
}
