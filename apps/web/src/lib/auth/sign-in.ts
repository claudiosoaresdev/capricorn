import { signIn } from 'next-auth/react'

import { resetAccessToken } from '../api/access-token'
import { SignInError } from '../api/errors'
import type { CredentialsKind } from './credentials-kind'

/** Código de `signIn` quando o login pede a segunda etapa. */
const MFA_REQUIRED = 'mfa_required'

export type SignInOutcome = 'signed-in' | 'mfa-required'

/**
 * Entra pelo provider Credentials do next-auth (`POST /auth/callback/
 * credentials`, que chama a API no servidor). Falha → `SignInError` com o
 * código da API (e o `Retry-After` de um 429).
 */
export async function signInWithCredentials(
  kind: CredentialsKind,
  fields: Record<string, string | undefined>,
): Promise<SignInOutcome> {
  const defined = Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value !== undefined),
  ) as Record<string, string>

  let result: Awaited<ReturnType<typeof signIn>>
  try {
    result = await signIn('credentials', {
      ...defined,
      kind,
      redirect: false,
    })
  } catch {
    throw new SignInError('network')
  }
  if (!result) throw new SignInError('unknown')
  if (!result.error) {
    resetAccessToken()
    return 'signed-in'
  }
  const [code = '', retryAfter = ''] = (result.code ?? '').split(':')
  if (code === MFA_REQUIRED) return 'mfa-required'
  const seconds = retryAfter === '' ? Number.NaN : Number(retryAfter)
  throw new SignInError(
    code || 'unknown',
    Number.isFinite(seconds) ? seconds : null,
  )
}
