import { accessToken } from './access-token'
import { api } from './client'
import type { Me } from './types'

/** `GET /me` com o access da sessão do next-auth; `null` sem sessão. */
export async function fetchMe(): Promise<Me | null> {
  if (!(await accessToken())) return null
  return (await api.get<Me>('/me')).data
}
