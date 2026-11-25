import { apiErrorCode, ApiUnreachableError, callApi } from './api'
import { isTokenPair, type TokenPair } from './tokens'

export type RefreshOutcome =
  | { ok: true; pair: TokenPair }
  /** `definitive`: a API recusou (a sessão acabou). */
  | { ok: false; code: string; definitive: boolean }

/**
 * Depois da troca, o mesmo refresh token ainda devolve o par novo por 10 s:
 * pedidos que saíram do navegador antes de ele gravar o cookie novo (e a
 * renderização logo depois do proxy, que ainda lê o cookie antigo) não
 * gastam outra troca. A janela de 30 s da API cobre outros processos.
 */
const REUSE_WINDOW_MS = 10_000

type Entry = { promise: Promise<RefreshOutcome>; settledAt?: number }

// no globalThis: o proxy e a renderização são bundles separados no mesmo
// processo e precisam ver as mesmas trocas
const STORE = Symbol.for('capricorn.web.refresh')
const scope = globalThis as typeof globalThis & {
  [STORE]?: Map<string, Entry>
}
const entries = (scope[STORE] ??= new Map<string, Entry>())

/** Só para testes. */
export function resetRefreshCache() {
  entries.clear()
}

async function exchange(
  refreshToken: string,
  incoming: Headers | undefined,
): Promise<RefreshOutcome> {
  try {
    const reply = await callApi('/auth/refresh', {
      method: 'POST',
      json: { refreshToken },
      incoming,
    })
    if (reply.status === 200 && isTokenPair(reply.data)) {
      return { ok: true, pair: reply.data }
    }
    const definitive = reply.status >= 400 && reply.status < 500
    return {
      ok: false,
      code:
        apiErrorCode(reply) ?? (definitive ? 'invalid_token' : 'unavailable'),
      definitive,
    }
  } catch (error) {
    if (error instanceof ApiUnreachableError) {
      return { ok: false, code: 'unavailable', definitive: false }
    }
    throw error
  }
}

function prune(now: number) {
  for (const [key, entry] of entries) {
    if (
      entry.settledAt !== undefined &&
      now - entry.settledAt > REUSE_WINDOW_MS
    ) {
      entries.delete(key)
    }
  }
}

/**
 * Troca o refresh token (`POST /auth/refresh`, rotativo: a API devolve um
 * refresh novo e o antigo deixa de valer). Pedidos simultâneos com o mesmo
 * token neste processo compartilham uma troca só.
 */
export function refreshTokens(
  refreshToken: string,
  incoming?: Headers,
): Promise<RefreshOutcome> {
  prune(Date.now())
  const existing = entries.get(refreshToken)
  if (existing) return existing.promise

  const entry: Entry = {
    promise: exchange(refreshToken, incoming).then((outcome) => {
      if (outcome.ok) entry.settledAt = Date.now()
      else entries.delete(refreshToken)
      return outcome
    }),
  }
  entries.set(refreshToken, entry)
  return entry.promise
}
