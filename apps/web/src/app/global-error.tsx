'use client'

import { useEffect } from 'react'

import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/components/ui/empty'

import { fontVariables } from './fonts'

import './globals.css'

type GlobalErrorProps = {
  error: unknown
  retry: () => void
}

/**
 * Conteúdo do erro do layout raiz: aqui não há next-intl nem tema, então o
 * texto fica no idioma padrão (pt-BR) e as cores seguem o sistema. Usa só
 * componentes sem provider (`Empty`, `Button`).
 */
export function GlobalErrorContent({ retry }: Pick<GlobalErrorProps, 'retry'>) {
  return (
    <main className="flex min-h-svh items-center justify-center bg-background p-12 text-foreground">
      <Empty
        variant="inline"
        className="max-w-[380px] flex-none gap-7 text-wrap"
      >
        <EmptyHeader className="max-w-none items-start gap-2">
          <EmptyTitle
            asChild
            className="font-display text-2xl font-bold tracking-tight"
          >
            <h1>Algo deu errado</h1>
          </EmptyTitle>
          <EmptyDescription className="text-base text-muted-foreground">
            Não deu para carregar o Capricorn agora. Tente de novo em instantes.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent className="max-w-none items-stretch">
          <Button type="button" size="xl" onClick={() => retry()}>
            Tentar de novo
          </Button>
        </EmptyContent>
      </Empty>
    </main>
  )
}

/** Erro no layout raiz: substitui o documento inteiro (`<html>` próprio). */
export default function GlobalError({ error, retry }: GlobalErrorProps) {
  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <html lang="pt-BR" className={fontVariables}>
      <body>
        <title>Capricorn</title>
        <GlobalErrorContent retry={retry} />
      </body>
    </html>
  )
}
