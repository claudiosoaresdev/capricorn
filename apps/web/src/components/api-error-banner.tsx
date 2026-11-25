'use client'

import { useTranslations } from 'next-intl'

import { FormAlert } from '@/components/form-alert'
import {
  errorCodeOf,
  errorMessageKey,
  retryAfterSeconds,
} from '@/lib/api/errors'

/**
 * Aviso de erro da API: 429 mostra "Muitas tentativas" com os minutos do
 * Retry-After; o resto, a mensagem traduzida do código (`common.errors`).
 */
export function ApiErrorBanner({ error }: { error: unknown }) {
  const t = useTranslations('common')

  if (errorCodeOf(error) === 'rate_limited') {
    const seconds = retryAfterSeconds(error)
    return (
      <FormAlert title={t('rateLimited.title')}>
        {seconds !== null
          ? t('rateLimited.description', {
              minutes: Math.max(1, Math.ceil(seconds / 60)),
            })
          : t('errors.rate_limited')}
      </FormAlert>
    )
  }
  return <FormAlert>{t(errorMessageKey(error))}</FormAlert>
}
