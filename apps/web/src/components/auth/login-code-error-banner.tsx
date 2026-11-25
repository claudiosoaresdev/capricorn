'use client'

import { useTranslations } from 'next-intl'

import { FormAlert } from '@/components/form-alert'
import {
  errorCodeOf,
  errorMessageKey,
  retryAfterSeconds,
} from '@/lib/api/errors'

/**
 * Aviso de erro do login com código: 429 mostra "Muitas tentativas" com os
 * minutos do Retry-After; o resto, a mensagem traduzida do código.
 * Usado no pedido do código e na tela de digitar.
 */
export function LoginCodeErrorBanner({ error }: { error: unknown }) {
  const t = useTranslations('loginCode')
  const tCommon = useTranslations('common')

  if (errorCodeOf(error) === 'rate_limited') {
    const seconds = retryAfterSeconds(error)
    return (
      <FormAlert title={t('rateLimited.title')}>
        {seconds !== null
          ? t('rateLimited.description', {
              minutes: Math.max(1, Math.ceil(seconds / 60)),
            })
          : tCommon('errors.rate_limited')}
      </FormAlert>
    )
  }
  return <FormAlert>{tCommon(errorMessageKey(error))}</FormAlert>
}
