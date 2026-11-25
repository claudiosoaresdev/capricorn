'use client'

import { useMutation } from '@tanstack/react-query'

import { resendVerification } from '@/services/auth.service'

/** Reenviar o link de confirmação (`POST /auth/verify-email/resend`, 3/h). */
export function useResendVerification() {
  return useMutation({
    mutationFn: () => resendVerification(),
  })
}
