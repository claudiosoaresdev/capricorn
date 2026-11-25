'use client'

import { useEffect, useRef } from 'react'
import { useTranslations } from 'next-intl'

import { AuthButton } from '@/components/auth/auth-button'
import { AuthResult } from '@/components/auth/auth-result'
import { useUrlToken } from '@/hooks/use-url-token'
import { useVerifyEmail } from '@/hooks/use-verify-email'
import { Link } from '@/i18n/navigation'
import { errorCodeOf, errorMessageKey } from '@/lib/api/errors'

/**
 * Confirmar e-mail (Paper AUTH-03): confirma assim que abre e mostra
 * confirmando → sucesso | link expirado | falha (tentar de novo).
 * "Enviar novo link" exige sessão; sem ela, o caminho é entrar.
 */
export function VerifyEmailView() {
  const t = useTranslations('verifyEmail')
  const tCommon = useTranslations('common')
  const token = useUrlToken()
  const verify = useVerifyEmail()
  const { mutate } = verify
  // o token é de uso único: StrictMode não pode mandá-lo duas vezes
  const started = useRef(false)

  useEffect(() => {
    if (!token || started.current) return
    started.current = true
    mutate(token)
  }, [token, mutate])

  const code = verify.error ? errorCodeOf(verify.error) : null
  const invalid =
    !token || code === 'invalid_token' || code === 'invalid_request'

  if (invalid) {
    return (
      <AuthResult
        icon="expired"
        title={t('invalid.title')}
        description={t('invalid.description')}
      >
        <AuthButton asChild>
          <Link href="/sign-in">{t('invalid.signIn')}</Link>
        </AuthButton>
      </AuthResult>
    )
  }

  if (verify.isSuccess) {
    return (
      <AuthResult
        icon="success"
        title={t('success.title')}
        description={t('success.description')}
      >
        <AuthButton asChild>
          <Link href="/sign-in">{t('success.signIn')}</Link>
        </AuthButton>
      </AuthResult>
    )
  }

  if (verify.isError) {
    return (
      <AuthResult
        icon="error"
        title={t('failed.title')}
        description={tCommon(errorMessageKey(verify.error))}
      >
        <AuthButton onClick={() => mutate(token)}>
          {t('failed.retry')}
        </AuthButton>
      </AuthResult>
    )
  }

  return (
    <AuthResult
      icon="pending"
      title={t('verifying.title')}
      description={t('verifying.description')}
    />
  )
}
