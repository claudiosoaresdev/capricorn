'use client'

import { useCallback } from 'react'
import type { FieldError } from 'react-hook-form'
import { useTranslations } from 'next-intl'

import type { ValidationMessage } from '@/lib/validation/auth'

/**
 * Texto traduzido do erro de um campo (os schemas zod guardam a chave em
 * `auth.validation.*`), para o `FieldError` do shadcn.
 */
export function useFieldMessage() {
  const t = useTranslations('auth')
  return useCallback(
    (error: FieldError | undefined) =>
      error?.message
        ? t(`validation.${error.message as ValidationMessage}`)
        : undefined,
    [t],
  )
}
