'use client'

import { useMutation } from '@tanstack/react-query'

import { api } from '@/lib/api/client'
import type { RequestLoginCodeInput } from '@/lib/validation/auth'

import { useDeviceName } from './use-device-name'

/**
 * Pede o código de entrar por e-mail: `POST /auth/login/code/request` (rota
 * pública do BFF). Sempre 202, com a mesma resposta exista ou não a conta.
 */
export function useRequestLoginCode() {
  const deviceName = useDeviceName()
  return useMutation({
    mutationFn: async (input: RequestLoginCodeInput) => {
      await api.post('/auth/login/code/request', {
        ...input,
        deviceName: deviceName(),
      })
    },
  })
}
