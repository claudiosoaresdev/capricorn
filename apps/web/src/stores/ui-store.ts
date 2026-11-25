import { create } from 'zustand'

/**
 * Estado de UI que atravessa telas sem ir para a URL.
 * Ex.: o e-mail digitado no login segue para "digite o código" / duas etapas.
 */
type UiState = {
  pendingEmail: string | null
  setPendingEmail: (email: string | null) => void
}

export const useUiStore = create<UiState>()((set) => ({
  pendingEmail: null,
  setPendingEmail: (pendingEmail) => set({ pendingEmail }),
}))
