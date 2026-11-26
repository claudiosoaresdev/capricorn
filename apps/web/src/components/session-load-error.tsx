'use client'

import { useTranslations } from 'next-intl'

import { LoadError } from '@/components/load-error'

/**
 * Falha ao carregar a sessão (`GET /me`) numa tela da área logada:
 * a mesma mensagem e o mesmo "Tentar de novo" em todas, em vez de esqueleto
 * eterno ou de um aviso que não é o caso (ex.: "não faz parte da empresa").
 * Não observa a sessão por conta própria: montar outro observador de uma
 * consulta com erro e sem dados busca de novo e volta a "pending".
 */
export function SessionLoadError({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations('common.session')

  return (
    <LoadError
      message={t('loadError')}
      retryLabel={t('retry')}
      onRetry={onRetry}
    />
  )
}
