import { create } from 'zustand'

/**
 * Access token da API (JWT de 15 min), só em memória: some ao recarregar a
 * página e volta pelo refresh, que fica no cookie httpOnly da API.
 */
type AuthState = {
  accessToken: string | null
  /** Vencimento do access token (epoch em ms). */
  expiresAt: number | null
  setAccessToken: (accessToken: string, expiresInSeconds: number) => void
  clear: () => void
}

export const useAuthStore = create<AuthState>()((set) => ({
  accessToken: null,
  expiresAt: null,
  setAccessToken: (accessToken, expiresInSeconds) =>
    set({ accessToken, expiresAt: Date.now() + expiresInSeconds * 1000 }),
  clear: () => set({ accessToken: null, expiresAt: null }),
}))
