import type { Session } from 'next-auth'
import { getCsrfToken, getSession } from 'next-auth/react'

import { AUTH_BASE_PATH } from '../auth/session-config'
import { notifySessionEnded } from './session-ended'

type Access = { token: string; expiresAt: number } | null

/** Pede a sessão de novo quando falta menos que isto para o access vencer. */
const EXPIRY_MARGIN_MS = 30_000

let current: Promise<Access> | null = null

/** Esquece o access guardado (depois de entrar ou sair). */
export function resetAccessToken() {
  current = null
}

/**
 * Força a renovação: `POST /auth/session` com `{ refresh: true }` (o mesmo
 * que o `update()` do next-auth faz), que roda o callback `jwt` e troca o
 * refresh token mesmo com o access ainda no prazo.
 */
async function forcedSession(): Promise<Session | null> {
  const csrfToken = await getCsrfToken()
  const response = await fetch(`${AUTH_BASE_PATH}/session`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ csrfToken, data: { refresh: true } }),
  })
  if (!response.ok) return null
  return (await response.json()) as Session | null
}

async function load(force: boolean): Promise<Access> {
  let session: Session | null
  try {
    session = force ? await forcedSession() : await getSession()
  } catch {
    return null
  }
  if (session?.error) {
    notifySessionEnded(session.error)
    return null
  }
  if (!session?.accessToken || !session.expiresAt) return null
  return { token: session.accessToken, expiresAt: session.expiresAt }
}

/**
 * Access token da sessão do next-auth para o axios (`null` sem sessão).
 * Guardado em memória; perto de vencer, pede a sessão de novo (o servidor
 * renova). Pedidos simultâneos compartilham a mesma busca.
 */
export async function accessToken(): Promise<string | null> {
  current ??= load(false)
  let access = await current
  if (access && access.expiresAt - Date.now() < EXPIRY_MARGIN_MS) {
    current = load(false)
    access = await current
  }
  return access?.token ?? null
}

let renewing: Promise<string | null> | null = null

/** A API disse que o access venceu: renova (uma vez para todos os pedidos). */
export function renewAccessToken(): Promise<string | null> {
  renewing ??= (async () => {
    current = load(true)
    const access = await current
    renewing = null
    return access?.token ?? null
  })()
  return renewing
}
