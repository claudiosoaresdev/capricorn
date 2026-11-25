'use client'

import { useMutation } from '@tanstack/react-query'

import type { RequestLoginCodeInput } from '@/lib/validation/auth'
import { requestLoginCode } from '@/services/auth.service'

import { useDeviceName } from './use-device-name'

/**
 * Pede o código de entrar por e-mail: `POST /auth/login/code/request` (rota
 * pública da API). Sempre 202, com a mesma resposta exista ou não a conta.
 */
export function useRequestLoginCode() {
  const deviceName = useDeviceName()
  return useMutation({
    mutationFn: (input: RequestLoginCodeInput) =>
      requestLoginCode({ ...input, deviceName: deviceName() }),
  })
}
