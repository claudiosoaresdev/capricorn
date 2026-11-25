'use client'

import { useState } from 'react'
import { type AbstractIntlMessages, NextIntlClientProvider } from 'next-intl'
import { ThemeProvider } from 'next-themes'

import { QueryClientProvider } from '@tanstack/react-query'
import { ReactQueryDevtools } from '@tanstack/react-query-devtools'
import { NuqsAdapter } from 'nuqs/adapters/next/app'

import { SessionEndedListener } from '@/components/session-ended-listener'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import type { Locale } from '@/i18n/routing'
import { makeQueryClient } from '@/lib/query-client'

type ProvidersProps = {
  children: React.ReactNode
  locale: Locale
  messages: AbstractIntlMessages
  timeZone: string
}

export function Providers({
  children,
  locale,
  messages,
  timeZone,
}: ProvidersProps) {
  // um cliente por montagem: nunca compartilhado entre requisições no servidor
  const [queryClient] = useState(makeQueryClient)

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
