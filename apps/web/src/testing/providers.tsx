import { type ReactNode, useState } from 'react'
import { NextIntlClientProvider } from 'next-intl'

import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import {
  NuqsTestingAdapter,
  type OnUrlUpdateFunction,
} from 'nuqs/adapters/testing'

import { TooltipProvider } from '@/components/ui/tooltip'

import messages from '../../messages/pt-BR.json'

/** Cliente novo por teste, sem novas tentativas. */
export function testQueryClient() {
  return new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
}

export function QueryWrapper({ children }: { children: ReactNode }) {
  const [client] = useState(testQueryClient)
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>
}

/** Wrapper de hooks com TanStack Query e as mensagens em pt-BR. */
export function createHookWrapper() {
  const queryClient = testQueryClient()
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <NextIntlClientProvider locale="pt-BR" messages={messages} timeZone="UTC">
        <QueryClientProvider client={queryClient}>
          {children}
        </QueryClientProvider>
      </NextIntlClientProvider>
    )
  }
  return { wrapper: Wrapper, queryClient }
}

type ProviderOptions = {
  /** Query da URL (nuqs), ex.: `?token=abc`. */
  searchParams?: string
  onUrlUpdate?: OnUrlUpdateFunction
}

/** Renderiza com TanStack Query, nuqs e as mensagens em pt-BR. */
export function renderWithProviders(
  ui: ReactNode,
  { searchParams, onUrlUpdate }: ProviderOptions = {},
) {
  const queryClient = testQueryClient()
  const result = render(
    <NextIntlClientProvider locale="pt-BR" messages={messages} timeZone="UTC">
      <QueryClientProvider client={queryClient}>
        <NuqsTestingAdapter
          searchParams={searchParams}
          onUrlUpdate={onUrlUpdate}
          hasMemory
        >
          {/* como no app (providers.tsx): Tooltip precisa do provider */}
          <TooltipProvider>{ui}</TooltipProvider>
        </NuqsTestingAdapter>
      </QueryClientProvider>
    </NextIntlClientProvider>,
  )
  return { ...result, queryClient }
}
