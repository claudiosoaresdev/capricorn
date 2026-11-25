'use client'

import { useEffect } from 'react'

import { fontVariables } from './fonts'

import './globals.css'

type GlobalErrorProps = {
  error: unknown
  retry: () => void
}

/**
 * Conteúdo do erro do layout raiz: aqui não há next-intl nem tema, então o
 * texto fica no idioma padrão (pt-BR) e as cores seguem o sistema.
 */
export function GlobalErrorContent({ retry }: Pick<GlobalErrorProps, 'retry'>) {
  return (
    <main className="flex min-h-svh items-center justify-center bg-background p-12 text-foreground">
      <div className="flex w-full max-w-[380px] flex-col gap-7">
        <div className="flex flex-col gap-2">
          <h1 className="font-display text-2xl font-bold tracking-tight">
            Algo deu errado
          </h1>
          <p className="text-base text-muted-foreground">
            Não deu para carregar o Capricorn agora. Tente de novo em instantes.
          </p>
        </div>
        <button
          type="button"
          onClick={() => retry()}
          className="h-10 rounded-md bg-primary px-4 font-semibold text-on-primary hover:bg-primary-hover"
        >
          Tentar de novo
        </button>
      </div>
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
