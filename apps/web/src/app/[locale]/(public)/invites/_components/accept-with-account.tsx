'use client'

import { useTranslations } from 'next-intl'

import { AuthHeader } from '@/components/auth/auth-header'
import { AuthResult } from '@/components/auth/auth-result'
import { FormAlert } from '@/components/form-alert'
import { Avatar, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { useAcceptInvite } from '@/hooks/use-accept-invite'
import { useLogout } from '@/hooks/use-logout'
import { Link, useRouter } from '@/i18n/navigation'
import { errorCodeOf, errorMessageKey } from '@/lib/api/errors'
import type { InvitePreview } from '@/lib/api/types'
import { useUiStore } from '@/stores/ui-store'

import { InviteExpired } from './invite-expired'
import { useSignInToAccept } from './use-sign-in-to-accept'

/** Respostas finais: o convite guardado não serve mais. */
const TERMINAL = new Set<string>(['invalid_token', 'already_member'])

type AcceptWithAccountProps = {
  token: string
  email: string
  /** Prévia do convite; sem ela o texto é neutro. */
  preview?: InvitePreview
}

/**
 * Convite com conta (Paper AUTH-09 "Com conta"): confirmar entra na empresa
 * com a sessão atual. E-mail diferente do convite → trocar de conta; já é
 * membro → ir para o início.
 */
export function AcceptWithAccount({
  token,
  email,
  preview,
}: AcceptWithAccountProps) {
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
        title={
          preview
            ? t('preview.alreadyMemberTitle', { company: preview.companyName })
            : t('alreadyMember.title')
        }
        description={t('alreadyMember.description')}
      >
        <Button size="xl" asChild>
          <Link href="/">
            {preview
              ? t('preview.alreadyMemberAction', {
                  company: preview.companyName,
                })
              : t('alreadyMember.action')}
          </Link>
        </Button>
      </AuthResult>
    )
  }

  if (code === 'invite_email_mismatch') {
    return (
      <AuthResult
        icon="error"
        title={t('emailMismatch.title')}
        description={
          preview
            ? t('preview.mismatchDescription', {
                inviteEmail: preview.email,
                email,
              })
            : t('emailMismatch.description', { email })
        }
      >
        <Button size="xl" disabled={logout.isPending} onClick={switchAccount}>
          {logout.isPending ? (
            <Spinner aria-hidden="true" role="presentation" />
          ) : null}
          {t('emailMismatch.switchAccount')}
        </Button>
        <Button size="xl" variant="outline" asChild>
          <Link href="/">{t('emailMismatch.back')}</Link>
        </Button>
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
      {preview ? (
        <Avatar
          variant="company"
          aria-hidden="true"
          className="size-12 rounded-md after:rounded-md"
        >
          <AvatarFallback className="rounded-md text-xl">
            {preview.companyName.charAt(0).toUpperCase()}
          </AvatarFallback>
        </Avatar>
      ) : null}
      <AuthHeader
        eyebrow={
          preview
            ? t('preview.eyebrow', { company: preview.companyName })
            : t('eyebrow')
        }
        title={
          preview
            ? t('preview.withAccountTitle', { company: preview.companyName })
            : t('withAccount.title')
        }
        description={
          preview
            ? t('preview.withAccountDescription', {
                inviter: preview.inviterName,
                role: t(`roles.${preview.role}`),
                email,
              })
            : t('withAccount.description', { email })
        }
      />

      {accept.error ? (
        <FormAlert>{tCommon(errorMessageKey(accept.error))}</FormAlert>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button size="xl" disabled={busy} onClick={onAccept}>
          {busy ? <Spinner aria-hidden="true" role="presentation" /> : null}
          {busy ? t('withAccount.accepting') : t('withAccount.accept')}
        </Button>
        <Button size="xl" variant="outline" asChild>
          <Link href="/" onClick={() => setPendingInviteToken(null)}>
            {t('withAccount.notNow')}
          </Link>
        </Button>
      </div>
    </div>
  )
}
