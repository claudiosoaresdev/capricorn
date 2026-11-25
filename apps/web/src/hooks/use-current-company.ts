'use client'

import { useEffect } from 'react'
import { useParams } from 'next/navigation'

import type { CompanyMembership } from '@/lib/api/types'
import { useCompanyStore } from '@/stores/company-store'

import { useSession } from './use-session'

/**
 * Empresa em uso: a da URL (`/configuracoes/empresas/[companyId]/…`), senão a
 * última escolhida no seletor, senão a primeira do `/me`. Abrir pela URL uma
 * empresa da pessoa também a guarda como a última escolhida.
 */
export function useCurrentCompany(): {
  company: CompanyMembership | null
  companies: CompanyMembership[]
  isLoading: boolean
} {
  const session = useSession()
  const params = useParams<{ companyId?: string }>()
  const lastCompanyId = useCompanyStore((state) => state.lastCompanyId)
  const setLastCompanyId = useCompanyStore((state) => state.setLastCompanyId)

  const companies = session.data?.companies ?? []
  const fromUrl = params?.companyId
  const byId = (id: string | null | undefined) =>
    id ? companies.find((company) => company.companyId === id) : undefined
  const urlCompany = byId(fromUrl)
  const company = urlCompany ?? byId(lastCompanyId) ?? companies[0] ?? null
  // só guarda a empresa da URL quando ela é da pessoa (uma URL alheia ou
  // digitada errado não apaga a última escolha boa)
  const urlCompanyId = urlCompany?.companyId

  useEffect(() => {
    if (urlCompanyId && urlCompanyId !== lastCompanyId) {
      setLastCompanyId(urlCompanyId)
    }
  }, [urlCompanyId, lastCompanyId, setLastCompanyId])

  return { company, companies, isLoading: session.isPending }
}
