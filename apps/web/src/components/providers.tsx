'use client'

import { useState } from 'react'
import { SessionProvider } from 'next-auth/react'
import { type AbstractIntlMessages, NextIntlClientProvider } from 'next-intl'
import { ThemeProvider } from 'next-themes'

import { QueryClientProvider } from '@tanstack/react-query'
import { ReactQueryDevtools } from '@tanstack/react-query-devtools'
import { NuqsAdapter } from 'nuqs/adapters/next/app'

import { SessionEndedListener } from '@/components/session-ended-listener'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { Locale } from '@/i18n/routing'
import { setApiBaseUrl } from '@/lib/api/client'
import { AUTH_BASE_PATH } from '@/lib/auth/session-config'
import { makeQueryClient } from '@/lib/query-client'

type ProvidersProps = {
  children: React.ReactNode
  /** URL da API que o navegador alcança (`PUBLIC_API_URL`). */
  apiUrl: string
  locale: Locale
  messages: AbstractIntlMessages
  timeZone: string
}

export function Providers({
  children,
  apiUrl,
  locale,
  messages,
  timeZone,
}: ProvidersProps) {
  // um cliente por montagem: nunca compartilhado entre requisições no servidor
  const [queryClient] = useState(makeQueryClient)
  // antes de qualquer consulta dos filhos
  setApiBaseUrl(apiUrl)

  return (
    <NextIntlClientProvider
      locale={locale}
      messages={messages}
      timeZone={timeZone}
    >
      <ThemeProvider
        // `class` para o shadcn, `data-theme` para @capricorn/design-tokens
        attribute={['class', 'data-theme']}
        defaultTheme="system"
        enableSystem
        disableTransitionOnChange
      >
        {/* rotas do next-auth em /auth; a sessão é lida sob demanda (axios) */}
        <SessionProvider basePath={AUTH_BASE_PATH} refetchOnWindowFocus={false}>
          <QueryClientProvider client={queryClient}>
            <SessionEndedListener />
            <NuqsAdapter>
              <TooltipProvider>{children}</TooltipProvider>
              <Toaster />
            </NuqsAdapter>
            {/* some sozinho no build de produção */}
            <ReactQueryDevtools buttonPosition="bottom-left" />
          </QueryClientProvider>
        </SessionProvider>
      </ThemeProvider>
    </NextIntlClientProvider>
  )
}
