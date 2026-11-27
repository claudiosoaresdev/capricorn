'use client'

import { useMutation } from '@tanstack/react-query'

import { drawHire } from '@/services/agents.service'

/**
 * Sorteio de quem vai chegar (`POST …/hires/draw`). É uma mutação porque cada
 * chamada sorteia de novo; o resultado fica só em memória.
 */
export function useHireDraw(companyId: string) {
  return useMutation({
    mutationFn: (roleId: string) => drawHire(companyId, roleId),
  })
}
