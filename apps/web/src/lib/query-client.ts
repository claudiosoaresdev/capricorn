import { QueryClient } from '@tanstack/react-query'
import { isAxiosError } from 'axios'

/** Erros 4xx são respostas definitivas da API; só falhas de rede/5xx repetem. */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (failureCount >= 2) return false
  if (isAxiosError(error) && error.response) {
    return error.response.status >= 500
  }
  return true
}

/**
 * Cliente global do TanStack Query: o provider e os hooks usam esta mesma
 * instância. No servidor nada é buscado nem guardado aqui (consultas só rodam
 * no navegador), então não há dados de uma requisição vazando para outra.
 */
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 30_000, retry: shouldRetry },
    mutations: { retry: false },
  },
})
