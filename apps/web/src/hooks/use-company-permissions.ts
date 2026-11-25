'use client'

import { useMemo } from 'react'

import type { CompanyMembership } from '@/lib/api/types'
import {
  type CompanyPermissions,
  companyPermissions,
} from '@/lib/company/permissions'

import { useSession } from './use-session'

/** Permissões de quem está logado na empresa (regras CASL do `/me`). */
export function useCompanyPermissions(
  company: CompanyMembership | null | undefined,
): CompanyPermissions | null {
  const userId = useSession().data?.user.id
  return useMemo(
    () => (company && userId ? companyPermissions(userId, company) : null),
    [company, userId],
  )
}
