import { api } from '@/lib/api/client'
import type { RecoveryCodes, TwoFactorSetup } from '@/lib/api/types'
import type {
  DisableTwoFactorInput,
  SetupTwoFactorInput,
} from '@/lib/validation/account'

/** Duas etapas da conta logada: `/auth/2fa/*`. */

export async function setupTwoFactor(
  input: SetupTwoFactorInput,
): Promise<TwoFactorSetup> {
  return (await api.post<TwoFactorSetup>('/auth/2fa/setup', input)).data
}

export async function enableTwoFactor(input: {
  code: string
}): Promise<RecoveryCodes> {
  return (await api.post<RecoveryCodes>('/auth/2fa/enable', input)).data
}

export async function regenerateRecoveryCodes(input: {
  code: string
}): Promise<RecoveryCodes> {
  return (await api.post<RecoveryCodes>('/auth/2fa/recovery-codes', input)).data
}

export async function disableTwoFactor(
  input: DisableTwoFactorInput,
): Promise<void> {
  await api.post('/auth/2fa/disable', input)
}
