'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'

import { AuthResult } from '@/components/auth/auth-result'
import { useSession } from '@/hooks/use-session'
import { useUrlToken } from '@/hooks/use-url-token'
import { useUiStore } from '@/stores/ui-store'

import { AcceptWithAccount } from './accept-with-account'
import { InviteExpired } from './invite-expired'
import { NewAccountForm } from './new-account-form'

/**
 * Aceitar convite (Paper AUTH-09). O token vem do link (`?token=`, tirado da
 * URL ao abrir) ou, depois de entrar para aceitar, do store de UI. Com sessão
 * a pessoa só confirma; sem sessão, cria a conta.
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

  if (!token) return <InviteExpired />
  if (session.isPending) {
    return <AuthResult icon="pending" title={t('loading')} />
  }
  if (session.data) {
    return <AcceptWithAccount token={token} email={session.data.user.email} />
  }
  return <NewAccountForm token={token} />
}
