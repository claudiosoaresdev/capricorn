import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'

type ProjectState = {
  /** Último projeto escolhido em cada empresa (só conveniência; a URL manda). */
  lastProjectIdByCompany: Record<string, string>
  setLastProjectId: (companyId: string, projectId: string) => void
}

/**
 * Lembra o projeto escolhido de cada empresa entre visitas (localStorage). Só
 * os ids. `skipHydration` evita diferença entre o HTML do servidor e o
 * primeiro render; `ProjectSwitcher` reidrata ao montar.
 */
export const useProjectStore = create<ProjectState>()(
  persist(
    (set) => ({
      lastProjectIdByCompany: {},
      setLastProjectId: (companyId, projectId) =>
        set((state) => ({
          lastProjectIdByCompany: {
            ...state.lastProjectIdByCompany,
            [companyId]: projectId,
          },
        })),
    }),
    {
      name: 'capricorn.project',
      storage: createJSONStorage(() => localStorage),
      partialize: ({ lastProjectIdByCompany }) => ({ lastProjectIdByCompany }),
      skipHydration: true,
    },
  ),
)
