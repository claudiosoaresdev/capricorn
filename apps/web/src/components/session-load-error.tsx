'use client'

import { useTranslations } from 'next-intl'

import { FormAlert } from '@/components/form-alert'
import { Button } from '@/components/ui/button'

/**
 * Falha ao carregar a sessão (`GET /api/session`) numa tela da área logada:
 * a mesma mensagem e o mesmo "Tentar de novo" em todas, em vez de esqueleto
 * eterno ou de um aviso que não é o caso (ex.: "não faz parte da empresa").
 * Não observa a sessão por conta própria: montar outro observador de uma
 * consulta com erro e sem dados busca de novo e volta a "pending".
 */
export function SessionLoadError({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations('common.session')

  return (
    <div className="flex flex-col items-start gap-3">
      <FormAlert>{t('loadError')}</FormAlert>
      <Button variant="outline" onClick={onRetry}>
        {t('retry')}
      </Button>
    </div>
  )
}
