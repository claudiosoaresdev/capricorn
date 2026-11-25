import { CredentialsSignin } from 'next-auth'

import {
  apiErrorCode,
  type ApiReply,
  ApiUnreachableError,
  callApi,
} from './api'
import { deviceNameFor } from './device-name-field'
import {
  isTokenPair,
  type SessionTokens,
  sessionTokensFrom,
  type TokenPair,
} from './tokens'

export type { CredentialsKind } from './credentials-kind'

/** Código de `signIn` quando o login pede a segunda etapa. */
export const MFA_REQUIRED = 'mfa_required'

/**
 * Falha do login com o código que o navegador recebe (`signIn(…).code`):
 * o `code` da API (`invalid_credentials`, `invalid_code`…),
 * `rate_limited:<segundos>`, `mfa_required`, `network` ou `unknown`.
 */
export class AuthCodeError extends CredentialsSignin {
  constructor(code: string) {
    super(code)
    this.code = code
  }
}

/** Desafio das duas etapas guardado num cookie httpOnly entre os passos. */
export type ChallengeStore = {
  get(): string | undefined
  set(challengeToken: string, maxAgeSeconds: number): void
  clear(): void
}

/** Usuário que o `authorize` devolve: vira o JWT da sessão. */
export type CredentialsUser = SessionTokens & { id: string }

type MfaChallenge = { challengeToken: string; expiresIn: number }

function isMfaChallenge(value: unknown): value is MfaChallenge {
  if (typeof value !== 'object' || value === null) return false
  const challenge = value as Record<string, unknown>
  return (
    challenge.mfaRequired === true &&
    typeof challenge.challengeToken === 'string' &&
    typeof challenge.expiresIn === 'number'
  )
}

/** 422 da API apontando o token (formato inválido = link que não serve). */
function isTokenIssue(reply: ApiReply): boolean {
  const { data } = reply
  if (typeof data !== 'object' || data === null || !('issues' in data)) {
    return false
  }
  const { issues } = data
  return (
    Array.isArray(issues) &&
    issues.some(
      (issue: unknown) =>
        typeof issue === 'object' &&
        issue !== null &&
        'path' in issue &&
        issue.path === 'token',
    )
  )
}

/** Código da falha da API para o navegador. */
export function failureCode(reply: ApiReply): string {
  if (reply.status === 429) return `rate_limited:${reply.retryAfter ?? ''}`
  if (reply.status === 422 && isTokenIssue(reply)) return 'invalid_token'
  const code = apiErrorCode(reply)
  if (code) return code
  return reply.status >= 500 ? 'network' : 'unknown'
}

function text(input: Record<string, unknown>, name: string) {
  const value = input[name]
  return typeof value === 'string' ? value : undefined
}

function required(input: Record<string, unknown>, name: string) {
  const value = text(input, name)
  if (value === undefined) throw new AuthCodeError('invalid_request')
  return value
}

function user(pair: TokenPair): CredentialsUser {
  return { id: pair.sessionId, ...sessionTokensFrom(pair) }
}

/**
 * `authorize` do provider Credentials: chama a API conforme o `kind` e
 * devolve os tokens (viram o JWT criptografado do next-auth). Com duas
 * etapas, guarda o desafio no cookie e falha com `mfa_required`; erro da API
 * → `AuthCodeError` com o código.
 */
export async function authorizeCredentials(
  input: Record<string, unknown>,
  incoming: Headers,
  challenge: ChallengeStore,
): Promise<CredentialsUser> {
  const deviceName = deviceNameFor(
    text(input, 'deviceName'),
    incoming.get('user-agent'),
  )

  let path: string
  let body: Record<string, string>
  switch (text(input, 'kind')) {
    case 'password':
      path = '/auth/login'
      body = {
        email: required(input, 'email'),
        password: required(input, 'password'),
        deviceName,
      }
      break
    case 'code':
      path = '/auth/login/code/verify'
      body = {
        email: required(input, 'email'),
        code: required(input, 'code'),
        deviceName,
      }
      break
    case 'two-factor': {
      const challengeToken = challenge.get()
      if (!challengeToken) throw new AuthCodeError('invalid_token')
      const code = text(input, 'code')
      const recoveryCode = text(input, 'recoveryCode')
      path = '/auth/2fa/verify'
      body = {
        challengeToken,
        deviceName,
        ...(code !== undefined ? { code } : {}),
        ...(recoveryCode !== undefined ? { recoveryCode } : {}),
      }
      break
    }
    case 'invite':
      path = '/invites/accept'
      body = {
        token: required(input, 'token'),
        name: required(input, 'name'),
        password: required(input, 'password'),
        deviceName,
      }
      break
    default:
      throw new AuthCodeError('invalid_request')
  }

  let reply: ApiReply
  try {
    reply = await callApi(path, { method: 'POST', json: body, incoming })
  } catch (error) {
    if (error instanceof ApiUnreachableError) throw new AuthCodeError('network')
    throw error
  }

  if (reply.status !== 200) {
    const code = failureCode(reply)
    // desafio vencido ou gasto: não serve mais
    if (path === '/auth/2fa/verify' && code === 'invalid_token') {
      challenge.clear()
    }
    throw new AuthCodeError(code)
  }

  // o convite com conta nova traz a sessão em `tokens`
  const data =
    path === '/invites/accept' &&
    typeof reply.data === 'object' &&
    reply.data !== null
      ? (reply.data as Record<string, unknown>).tokens
      : reply.data

  if (isTokenPair(data)) {
    challenge.clear()
    return user(data)
  }
  if (isMfaChallenge(data)) {
    challenge.set(data.challengeToken, data.expiresIn)
    throw new AuthCodeError(MFA_REQUIRED)
  }
  throw new AuthCodeError('unknown')
}
