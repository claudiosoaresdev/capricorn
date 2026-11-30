'use client'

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
import { queryClient } from '@/lib/query-client'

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
        // claro por padrão; seguir o sistema é escolha de cada pessoa no seletor de tema
        defaultTheme="light"
        enableSystem
        disableTransitionOnChange
      >
        <QueryClientProvider client={queryClient}>
          <SessionEndedListener />
          <NuqsAdapter>
            <TooltipProvider>{children}</TooltipProvider>
            <Toaster />
          </NuqsAdapter>
          {/* some sozinho no build de produção */}
          <ReactQueryDevtools buttonPosition="bottom-left" />
        </QueryClientProvider>
      </ThemeProvider>
    </NextIntlClientProvider>
  )
}
