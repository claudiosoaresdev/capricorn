import { apiData, apiErrorCode, ApiUnreachableError, callApi } from './api'
import { isTokenPair, type TokenPair } from './cookies'

export type RefreshOutcome =
  | { ok: true; pair: TokenPair }
  /** `definitive`: a API recusou (a sessão acabou; limpar os cookies). */
  | { ok: false; code: string; definitive: boolean }

/**
 * Depois da troca, o mesmo refresh token ainda devolve o par novo por 10 s:
 * pedidos que saíram do navegador antes de ele gravar os cookies novos não
 * gastam outra troca (a janela de 30 s da API cobre outros processos).
 */
const REUSE_WINDOW_MS = 10_000

type Entry = { promise: Promise<RefreshOutcome>; settledAt?: number }
const entries = new Map<string, Entry>()

/** Só para testes. */
export function resetRefreshCache() {
  entries.clear()
}

async function exchange(
  refreshToken: string,
  incoming: Headers,
): Promise<RefreshOutcome> {
  try {
    const result = await callApi('/auth/refresh', {
      method: 'POST',
      incoming,
      json: { refreshToken },
    })
    const data = apiData(result)
    if (result.status === 200 && isTokenPair(data))
      return { ok: true, pair: data }
    const definitive = result.status >= 400 && result.status < 500
    return {
      ok: false,
      code:
        apiErrorCode(result) ?? (definitive ? 'invalid_token' : 'unavailable'),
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
 * Troca o refresh token (`POST /auth/refresh`, rotativo). Pedidos simultâneos
 * com o mesmo token neste processo compartilham uma troca só.
 */
export function refreshSession(
  refreshToken: string,
  incoming: Headers,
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
