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

export function makeQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { staleTime: 30_000, retry: shouldRetry },
      mutations: { retry: false },
    },
  })
}
