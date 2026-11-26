'use client'

import { useEffect } from 'react'
import { useTranslations } from 'next-intl'

import { NotFoundView } from '@/components/not-found-view'
import { Button } from '@/components/ui/button'
import { Link } from '@/i18n/navigation'

type ErrorProps = {
  error: unknown
  /** Busca de novo os Server Components do trecho e renderiza outra vez. */
  retry: () => void
}

/**
 * Erro numa página ou layout dentro de `[locale]` (ex.: a API fora do ar
 * quando o layout da área logada confere a sessão). Mensagem traduzida, no
 * tema do app, com "Tentar de novo" e o caminho de volta ao início.
 */
export default function LocaleError({ error, retry }: ErrorProps) {
  const t = useTranslations('error')

  useEffect(() => {
    console.error(error)
  }, [error])

  return (
    <NotFoundView
      eyebrow={t('eyebrow')}
      title={t('title')}
      description={t('description')}
      action={
        <div className="flex flex-col gap-3">
          {/* mantém o peso 500 desta tela (o `lg` já vem 600) */}
          <Button size="lg" onClick={() => retry()} className="font-medium">
            {t('retry')}
          </Button>
          <Button asChild size="lg" variant="outline" className="font-medium">
            <Link href="/">{t('back')}</Link>
          </Button>
        </div>
      }
    />
  )
}
