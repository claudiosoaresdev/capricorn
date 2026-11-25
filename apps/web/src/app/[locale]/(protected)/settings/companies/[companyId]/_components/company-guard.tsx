'use client'

import type { ReactNode } from 'react'
import { notFound } from 'next/navigation'

import { useSession } from '@/hooks/use-session'

type CompanyGuardProps = { companyId: string; children: ReactNode }

/**
 * Telas de uma empresa: a empresa vem da URL e precisa ser da pessoa (o `/me`
 * da sessão). Sem vínculo → 404, como a API (`/companies/:companyId/*`
 * responde 404 sem vínculo).
 */
export function CompanyGuard({ companyId, children }: CompanyGuardProps) {
  const session = useSession()
  if (
    session.data &&
    !session.data.companies.some((company) => company.companyId === companyId)
  ) {
    notFound()
  }
  return children
}
