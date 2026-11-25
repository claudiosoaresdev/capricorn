import { create } from 'zustand'

/**
 * Estado de UI que atravessa telas sem ir para a URL.
 * Ex.: o e-mail digitado no login segue para "digite o código" / duas etapas;
 * o token do convite espera a pessoa entrar para aceitar.
 */
type UiState = {
  pendingEmail: string | null
  setPendingEmail: (email: string | null) => void
  /** Convite a aceitar depois de entrar (só em memória, nunca na URL). */
  pendingInviteToken: string | null
  setPendingInviteToken: (token: string | null) => void
  /**
   * Desafio das duas etapas entre o login e o código (só em memória; vale
   * 5 min). Sem ele a tela de duas etapas pede para entrar de novo.
   */
  twoFactorChallenge: string | null
  setTwoFactorChallenge: (challengeToken: string | null) => void
}

export const useUiStore = create<UiState>()((set) => ({
  pendingEmail: null,
  setPendingEmail: (pendingEmail) => set({ pendingEmail }),
  pendingInviteToken: null,
  setPendingInviteToken: (pendingInviteToken) => set({ pendingInviteToken }),
  twoFactorChallenge: null,
  setTwoFactorChallenge: (twoFactorChallenge) => set({ twoFactorChallenge }),
}))
