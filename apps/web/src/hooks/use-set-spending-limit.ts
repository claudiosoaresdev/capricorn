'use client'

import { useMutation } from '@tanstack/react-query'

import { queryClient } from '@/lib/query-client'
import {
  setSpendingLimit,
  type SpendingLimitInput,
} from '@/services/spending.service'

import { spendingQueryKey } from './use-spending'

/** Muda (ou tira) o limite da empresa ou de um squad; a resposta já é a visão nova. */
export function useSetSpendingLimit(companyId: string) {
  return useMutation({
    mutationFn: (input: SpendingLimitInput) =>
      setSpendingLimit(companyId, input),
    onSuccess: (view) =>
      queryClient.setQueryData(spendingQueryKey(companyId), view),
  })
}
