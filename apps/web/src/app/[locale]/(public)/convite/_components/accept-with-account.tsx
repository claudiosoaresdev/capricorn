'use client'

import { useTranslations } from 'next-intl'

import { AuthButton } from '@/components/auth/auth-button'
import { AuthHeader } from '@/components/auth/auth-header'
import { AuthResult } from '@/components/auth/auth-result'
import { FormBanner } from '@/components/auth/form-banner'
import { Spinner } from '@/components/ui/spinner'
import { useAcceptInvite } from '@/hooks/use-accept-invite'
import { useLogout } from '@/hooks/use-logout'
import { Link, useRouter } from '@/i18n/navigation'
import { errorCodeOf, errorMessageKey } from '@/lib/api/errors'
import { useUiStore } from '@/stores/ui-store'

import { InviteExpired } from './invite-expired'
import { useSignInToAccept } from './use-sign-in-to-accept'

/** Respostas finais: o convite guardado não serve mais. */
const TERMINAL = new Set<string>(['invalid_token', 'already_member'])

type AcceptWithAccountProps = { token: string; email: string }

/**
 * Convite com conta (Paper AUTH-09 "Com conta"): confirmar entra na empresa
 * com a sessão atual. E-mail diferente do convite → trocar de conta; já é
 * membro → ir para o início.
 */
export function AcceptWithAccount({ token, email }: AcceptWithAccountProps) {
  const t = useTranslations('invite')
  const tCommon = useTranslations('common')
  const router = useRouter()
  const accept = useAcceptInvite()
  const logout = useLogout()
  const setPendingInviteToken = useUiStore(
    (state) => state.setPendingInviteToken,
  )
  const signInToAccept = useSignInToAccept(token)

  const code = accept.error ? errorCodeOf(accept.error) : null

  // sair esquece a sessão e esta tela desmonta: a promessa (e não o callback
  // do mutate, que não roda depois de desmontar) segue para o login
  const switchAccount = async () => {
    await logout.mutateAsync().catch(() => undefined)
    signInToAccept()
  }

  if (code === 'invalid_token') return <InviteExpired />

  if (code === 'already_member') {
    return (
      <AuthResult
        icon="success"
        title={t('alreadyMember.title')}
        description={t('alreadyMember.description')}
      >
        <AuthButton asChild>
          <Link href="/">{t('alreadyMember.action')}</Link>
        </AuthButton>
      </AuthResult>
    )
  }

  if (code === 'invite_email_mismatch') {
    return (
      <AuthResult
        icon="error"
        title={t('emailMismatch.title')}
        description={t('emailMismatch.description', { email })}
      >
        <AuthButton disabled={logout.isPending} onClick={switchAccount}>
          {logout.isPending ? (
            <Spinner aria-hidden="true" role="presentation" />
          ) : null}
          {t('emailMismatch.switchAccount')}
        </AuthButton>
        <AuthButton tone="secondary" asChild>
          <Link href="/">{t('emailMismatch.back')}</Link>
        </AuthButton>
      </AuthResult>
    )
  }

  const onAccept = () =>
    accept.mutate(
      { token },
      {
        onSuccess: () => {
          setPendingInviteToken(null)
          router.replace('/')
        },
        onError: (error) => {
          // convite gasto ou inútil: não guardar para depois
          if (TERMINAL.has(errorCodeOf(error))) setPendingInviteToken(null)
        },
      },
    )
  const busy = accept.isPending || accept.isSuccess

  return (
    <div className="flex flex-col gap-7">
      <AuthHeader
        eyebrow={t('eyebrow')}
        title={t('withAccount.title')}
        description={t('withAccount.description', { email })}
      />

      {accept.error ? (
        <FormBanner>{tCommon(errorMessageKey(accept.error))}</FormBanner>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <AuthButton disabled={busy} onClick={onAccept}>
          {busy ? <Spinner aria-hidden="true" role="presentation" /> : null}
          {busy ? t('withAccount.accepting') : t('withAccount.accept')}
        </AuthButton>
        <AuthButton tone="secondary" asChild>
          <Link href="/" onClick={() => setPendingInviteToken(null)}>
            {t('withAccount.notNow')}
          </Link>
        </AuthButton>
      </div>
    </div>
  )
}
