'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'

import { AuthResult } from '@/components/auth/auth-result'
import { useInvitePreview } from '@/hooks/use-invite-preview'
import { useSession } from '@/hooks/use-session'
import { useUrlToken } from '@/hooks/use-url-token'
import { errorCodeOf } from '@/lib/api/errors'
import { useUiStore } from '@/stores/ui-store'

import { AcceptWithAccount } from './accept-with-account'
import { InviteExpired } from './invite-expired'
import { NewAccountForm } from './new-account-form'

/**
 * Aceitar convite (Paper AUTH-09). O token vem do link (`?token=`, tirado da
 * URL ao abrir) ou, depois de entrar para aceitar, do store de UI. A prévia
 * (`GET /invites/preview`) mostra empresa, quem convidou, papel e e-mail;
 * convite inválido → "Convite expirado". Com sessão a pessoa só confirma; sem
 * sessão, cria a conta.
 */
export function AcceptInviteView() {
  const t = useTranslations('invite')
  const urlToken = useUrlToken()
  const storedToken = useUiStore((state) => state.pendingInviteToken)
  const current = urlToken ?? storedToken
  // a tela guarda o token: limpar o store depois de aceitar não pode virar
  // "Convite expirado" antes da navegação terminar
  const [keptToken, setKeptToken] = useState(current)
  if (current !== null && current !== keptToken) setKeptToken(current)
  const token = current ?? keptToken
  const session = useSession()
  const preview = useInvitePreview(token)
  const setPendingInviteToken = useUiStore(
    (state) => state.setPendingInviteToken,
  )

  const previewCode = preview.error ? errorCodeOf(preview.error) : null
  const invalid =
    previewCode === 'invalid_token' || previewCode === 'invalid_request'

  // convite que não serve: não guardar para depois do login
  useEffect(() => {
    if (invalid) setPendingInviteToken(null)
  }, [invalid, setPendingInviteToken])

  if (!token || invalid) return <InviteExpired />
  if (session.isPending || preview.isPending) {
    return <AuthResult icon="pending" title={t('loading')} />
  }
  // sem a prévia (rede, 429), as telas seguem com o texto neutro
  const details = preview.data
  if (session.data) {
    return (
      <AcceptWithAccount
        token={token}
        email={session.data.user.email}
        preview={details}
      />
    )
  }
  return <NewAccountForm token={token} preview={details} />
}
