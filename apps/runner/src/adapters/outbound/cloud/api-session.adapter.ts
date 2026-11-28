import { hostname } from 'node:os'

import type { KeyVaultPort } from '../../../application/ports/outbound/key-vault.port.js'

export const LOGIN_AGAIN = 'Faça login de novo: capricorn-runner login'

/** Cookie do refresh token na API (`apps/api/.../session-cookie.ts`). */
const REFRESH_COOKIE = 'cap_refresh'

/**
 * Limite do `deviceName` na API (`DEVICE_NAME_MAX_CHARS` em
 * `apps/api/.../http/routes/schemas.ts`). Duplicado aqui de propósito: o runner não importa
 * da API. Se a regra de lá mudar, mude aqui também.
 */
const DEVICE_NAME_MAX_CHARS = 40

const DEVICE_PREFIX = 'Runner · '

/** `Runner · <hostname>` sem o `.local` do macOS e cortado no limite da API. */
function deviceNameFor(host: string): string {
  const short = host.replace(/\.local$/i, '')
  return `${DEVICE_PREFIX}${short}`.slice(0, DEVICE_NAME_MAX_CHARS).trimEnd()
}

/** Renova o access um pouco antes de vencer (o da API dura 900 s). */
const EXPIRY_MARGIN_MS = 60_000

/** A sessão acabou (sem refresh no keychain ou refresh recusado): só um login novo resolve. */
export class LoginRequiredError extends Error {
  override readonly name = 'LoginRequiredError'
  constructor() {
    super(LOGIN_AGAIN)
  }
}

/** Resposta de erro da API: `{ code, message }` (pt-BR). */
export class ApiError extends Error {
  override readonly name = 'ApiError'
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

export type LoginStep =
  { status: 'done' } | { status: 'mfa'; challengeToken: string }

interface TokenPair {
  accessToken: string
  refreshToken?: string
  expiresIn: number
}

interface MfaChallenge {
  mfaRequired: true
  challengeToken: string
}

export interface ApiResponse {
  readonly status: number
  readonly body: unknown
}

export interface ApiSessionOptions {
  /** URL da API (ex.: `http://localhost:3333`). */
  readonly apiUrl: string
  readonly keys: KeyVaultPort
  /** Padrão: o `fetch` global do Node. */
  readonly fetch?: typeof fetch
  /** Padrão: `os.hostname()`. */
  readonly hostname?: string
  readonly now?: () => number
}

/**
 * Sessão do runner na API, como um app de computador (sem `Origin`): login por e-mail e
 * senha ou por código do e-mail (e segunda etapa, se a conta tiver), com
 * `deviceName: 'Runner · <hostname>'`. A senha manda `deviceKind: 'desktop'`; a API registra
 * todo login por código como `desktop` (as rotas de código não aceitam o campo). O refresh token fica só no keychain (`refresh-token`); o access, só em
 * memória.
 *
 * Renovação: `POST /auth/refresh` com `{ refreshToken }` no corpo **e** o cookie
 * `cap_refresh`. A API de hoje lê o corpo dos apps e o cookie só do web (Origin liberada);
 * mandar os dois funciona nos dois casos. O refresh novo vem do corpo ou do `Set-Cookie`.
 */
export class ApiSession {
  private readonly apiUrl: string
  private readonly fetch: typeof fetch
  private readonly now: () => number
  readonly deviceName: string
  private access: { token: string; expiresAt: number } | undefined
  private refreshing: Promise<string> | undefined

  constructor(private readonly options: ApiSessionOptions) {
    this.apiUrl = options.apiUrl.replace(/\/+$/, '')
    this.fetch = options.fetch ?? globalThis.fetch
    this.now = options.now ?? Date.now
    this.deviceName = deviceNameFor(options.hostname ?? hostname())
  }

  async requestLoginCode(email: string): Promise<void> {
    await this.post('/auth/login/code/request', {
      email,
      deviceName: this.deviceName,
    })
  }

  async verifyLoginCode(email: string, code: string): Promise<LoginStep> {
    const { body } = await this.post('/auth/login/code/verify', {
      email,
      code: code.trim(),
      deviceName: this.deviceName,
    })
    return this.finishLogin(body as TokenPair | MfaChallenge)
  }

  /**
   * Login com e-mail e senha (`POST /auth/login`, só computador). A senha vai só no corpo
   * deste pedido: não é guardada nem logada; só os tokens ficam (como no login por código).
   */
  async loginWithPassword(email: string, password: string): Promise<LoginStep> {
    const { body } = await this.post('/auth/login', {
      email,
      password,
      deviceName: this.deviceName,
      deviceKind: 'desktop',
    })
    return this.finishLogin(body as TokenPair | MfaChallenge)
  }

  private async finishLogin(
    result: TokenPair | MfaChallenge,
  ): Promise<LoginStep> {
    if ('mfaRequired' in result) {
      return { status: 'mfa', challengeToken: result.challengeToken }
    }
    await this.keep(result, undefined)
    return { status: 'done' }
  }

  /** Segunda etapa: código de 6 dígitos do app ou código de recuperação (`xxxx-xxxx`). */
  async verifyTwoFactor(challengeToken: string, code: string): Promise<void> {
    const value = code.trim()
    const { body } = await this.post('/auth/2fa/verify', {
      challengeToken,
      ...(/^\d{6}$/.test(value) ? { code: value } : { recoveryCode: value }),
      deviceName: this.deviceName,
    })
    await this.keep(body as TokenPair, undefined)
  }

  /** Access token válido (renova pelo refresh do keychain quando precisa). */
  async accessToken(): Promise<string> {
    if (
      this.access !== undefined &&
      this.now() < this.access.expiresAt - EXPIRY_MARGIN_MS
    ) {
      return this.access.token
    }
    return this.refresh()
  }

  /** Força a renovação. Chamadas ao mesmo tempo dividem um pedido só (o refresh gira). */
  refresh(): Promise<string> {
    this.refreshing ??= this.doRefresh().finally(() => {
      this.refreshing = undefined
    })
    return this.refreshing
  }

  /** Pedido autenticado com `Bearer`; em 401 renova uma vez e tenta de novo. Erro → `ApiError`. */
  async request(
    method: string,
    path: string,
    body?: unknown,
  ): Promise<ApiResponse> {
    const send = async (token: string) =>
      this.fetch(this.url(path), {
        method,
        headers: {
          authorization: `Bearer ${token}`,
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      })
    let response = await send(await this.accessToken())
    if (response.status === 401) response = await send(await this.refresh())
    return read(response)
  }

  private async doRefresh(): Promise<string> {
    const refreshToken = await this.options.keys.get('refresh-token')
    if (refreshToken === undefined) throw new LoginRequiredError()
    const response = await this.fetch(this.url('/auth/refresh'), {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        cookie: `${REFRESH_COOKIE}=${refreshToken}`,
      },
      body: JSON.stringify({ refreshToken }),
    })
    // A API responde 401 a todo refresh inválido (invalid_token, session_expired,
    // session_revoked, refresh_reuse): só um login novo resolve. Outros erros (5xx no deploy,
    // 429, 502 do proxy) viram `ApiError` e quem chamou tenta de novo; o refresh fica.
    if (response.status === 401) throw new LoginRequiredError()
    const { body } = await read(response)
    const pair = body as TokenPair
    await this.keep(pair, refreshCookie(response))
    return pair.accessToken
  }

  private async keep(pair: TokenPair, cookie: string | undefined) {
    const refreshToken = pair.refreshToken ?? cookie
    if (refreshToken !== undefined) {
      await this.options.keys.set('refresh-token', refreshToken)
    }
    this.access = {
      token: pair.accessToken,
      expiresAt: this.now() + pair.expiresIn * 1000,
    }
  }

  private async post(path: string, body: unknown): Promise<ApiResponse> {
    return read(
      await this.fetch(this.url(path), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    )
  }

  private url(path: string): string {
    return `${this.apiUrl}${path}`
  }
}

async function read(response: Response): Promise<ApiResponse> {
  const text = await response.text()
  let body: unknown
  try {
    body = text === '' ? undefined : JSON.parse(text)
  } catch {
    body = undefined
  }
  if (response.ok) return { status: response.status, body }
  const error = (body ?? {}) as {
    code?: string
    message?: string
    issues?: { path?: string; message?: string }[]
  }
  const base = error.message ?? `A API respondeu ${response.status}.`
  const issue = error.issues?.[0]
  const detail =
    issue?.message === undefined
      ? ''
      : ` (${issue.path === undefined ? '' : `${issue.path}: `}${issue.message})`
  throw new ApiError(
    response.status,
    error.code ?? `http_${response.status}`,
    `${base}${detail}`,
  )
}

function refreshCookie(response: Response): string | undefined {
  for (const cookie of response.headers.getSetCookie()) {
    const value = new RegExp(`^${REFRESH_COOKIE}=([^;]+)`).exec(cookie)?.[1]
    if (value !== undefined) return value
  }
  return undefined
}
