import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

type CompanyState = {
  /** Última empresa escolhida no seletor (só conveniência; a URL manda). */
  lastCompanyId: string | null
  setLastCompanyId: (companyId: string | null) => void
}

/**
 * Lembra a empresa escolhida entre visitas (localStorage). Só o id: nada da
 * conta fica guardado. `skipHydration` evita diferença entre o HTML do
 * servidor e o primeiro render; `CompanySwitcher` reidrata ao montar.
 */
export const useCompanyStore = create<CompanyState>()(
  persist(
    (set) => ({
      lastCompanyId: null,
      setLastCompanyId: (lastCompanyId) => set({ lastCompanyId }),
    }),
    {
      name: 'capricorn.company',
      storage: createJSONStorage(() => localStorage),
      partialize: ({ lastCompanyId }) => ({ lastCompanyId }),
      skipHydration: true,
    },
  ),
)
