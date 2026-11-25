'use client'

import { useCallback } from 'react'
import { useTranslations } from 'next-intl'

import { deviceNameFrom } from '@/lib/session/device-name'

/** Nome amigável deste aparelho para a sessão ("Chrome no macOS"). */
export function useDeviceName() {
  const t = useTranslations('auth.device')
  return useCallback(
    () =>
      deviceNameFrom(navigator.userAgent, {
        format: (parts) => t('name', parts),
        fallback: t('fallback'),
      }),
    [t],
  )
}
