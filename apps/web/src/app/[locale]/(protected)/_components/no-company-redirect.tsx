'use client'

import { useEffect } from 'react'

import { useSession } from '@/hooks/use-session'
import { useRouter } from '@/i18n/navigation'

/** Sem empresa ainda → "Criar a empresa" (passo 2 de 2 do cadastro). */
export function NoCompanyRedirect() {
  const session = useSession()
  const router = useRouter()
  const noCompany = session.data?.companies.length === 0

  useEffect(() => {
    if (noCompany) router.replace('/companies/new')
  }, [noCompany, router])

  return null
}
