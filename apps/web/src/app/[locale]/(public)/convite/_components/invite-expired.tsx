'use client'

import { useTranslations } from 'next-intl'

import { AuthButton } from '@/components/auth/auth-button'
import { AuthResult } from '@/components/auth/auth-result'
import { Link } from '@/i18n/navigation'

/** Convite vencido, revogado, já usado ou link sem token (401 `invalid_token`). */
export function InviteExpired() {
  const t = useTranslations('invite.expired')
  return (
    <AuthResult
      icon="expired"
      title={t('title')}
      description={t('description')}
    >
      <AuthButton asChild>
        <Link href="/">{t('action')}</Link>
      </AuthButton>
    </AuthResult>
  )
}
