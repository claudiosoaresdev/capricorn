'use client'

import { useMutation } from '@tanstack/react-query'

import { api } from '@/lib/api/client'

/** Reenviar o link de confirmação (`POST /auth/verify-email/resend`, 3/h). */
export function useResendVerification() {
  return useMutation({
    mutationFn: async () => {
      await api.post('/auth/verify-email/resend')
    },
  })
}
