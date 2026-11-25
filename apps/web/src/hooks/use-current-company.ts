'use client'

import { useEffect } from 'react'
import { useParams } from 'next/navigation'

import type { CompanyMembership } from '@/lib/api/types'
import { useCompanyStore } from '@/stores/company-store'

import { useSession } from './use-session'

/**
 * Empresa em uso: a da URL (`/configuracoes/empresas/[companyId]/…`), senão a
 * última escolhida no seletor, senão a primeira do `/me`. Abrir uma empresa
 * pela URL também a guarda como a última escolhida.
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
  const company = byId(fromUrl) ?? byId(lastCompanyId) ?? companies[0] ?? null

  useEffect(() => {
    if (fromUrl && fromUrl !== lastCompanyId) setLastCompanyId(fromUrl)
  }, [fromUrl, lastCompanyId, setLastCompanyId])

  return { company, companies, isLoading: session.isPending }
}
